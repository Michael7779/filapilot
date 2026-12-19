import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import {
  createInventoryWithMembers,
  createLoggedInUser,
  createPrinterIn,
  createSpoolIn,
  resetInventoryData,
  type TestUser
} from "../helpers/fixtures.js";

describe("Ausgewaehlte Spulen in ein anderes Lager verschieben", () => {
  const app = createApp();
  let owner: TestUser;
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let source = "";
  let target = "";
  let foreign = "";
  let unopened = "";
  let used = "";

  const move = (user: TestUser | null, body: object) => {
    const req = request(app).post("/api/spools/move").send(body);
    return user ? req.set("Cookie", user.cookie) : req;
  };
  const input = (over: object = {}): object => ({ inventoryId: source, targetInventoryId: target, spoolIds: [unopened, used], ...over });
  const spool = (id: string) => prisma.spool.findUniqueOrThrow({ where: { id } });
  const slotsOf = (spoolId: string): Promise<number> => prisma.amsSlotAssignment.count({ where: { spoolId } });

  before(async () => {
    await resetInventoryData();
    owner = await createLoggedInUser(app, "pickowner");
    editor = await createLoggedInUser(app, "pickeditor");
    viewer = await createLoggedInUser(app, "pickviewer");
    outsider = await createLoggedInUser(app, "pickoutsider");
  });

  // Die Benutzer bleiben bestehen (angemeldet), nur der Bestand wird je Test neu angelegt.
  async function clearStock(): Promise<void> {
    await prisma.auditLog.deleteMany();
    await prisma.amsSlotAssignment.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.printer.deleteMany();
    await prisma.inventory.deleteMany();
  }

  beforeEach(async () => {
    await clearStock();
    const members = [
      { userId: owner.id, role: "OWNER" as const },
      { userId: editor.id, role: "EDITOR" as const },
      { userId: viewer.id, role: "VIEWER" as const }
    ];
    source = (await createInventoryWithMembers("Wahl Quelle", members)).id;
    target = (await createInventoryWithMembers("Wahl Ziel", members)).id;
    foreign = (await createInventoryWithMembers("Wahl Fremd", [{ userId: outsider.id, role: "OWNER" }])).id;
    unopened = (await createSpoolIn(source, "Neu", 1000)).id;
    used = (await createSpoolIn(source, "Angefangen", 400)).id;
    await prisma.spool.update({ where: { id: used }, data: { openedAt: new Date(), bambuCloudId: "cloud-used" } });
    await prisma.spoolWeightLog.create({ data: { spoolId: used, inventoryId: source, deltaG: -600, remainingG: 400, source: "MANUAL" } });
    const printer = await createPrinterIn(source);
    await prisma.amsSlotAssignment.create({ data: { printerId: printer.id, slotIndex: 0, spoolId: used } });
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  async function assertNothingMoved(): Promise<void> {
    assert.equal(await prisma.spool.count({ where: { inventoryId: source } }), 2);
    assert.equal(await slotsOf(used), 1);
  }

  it("lehnt anonym (401), Betrachter (403) und Fremde (404) ab", async () => {
    assert.equal((await move(null, input())).status, 401);
    assert.equal((await move(viewer, input())).status, 403);
    assert.equal((await move(outsider, input())).status, 404);
    await assertNothingMoved();
  });

  it("verlangt das Recht zum Bearbeiten auch im Ziel: fremdes Lager 404", async () => {
    assert.equal((await move(editor, input({ targetInventoryId: foreign }))).status, 404);
    await assertNothingMoved();
  });

  it("verschiebt nichts, wenn eine fremde Spule untergemischt ist (404)", async () => {
    const alien = (await createSpoolIn(foreign, "Fremd")).id;
    assert.equal((await move(owner, input({ spoolIds: [used, alien] }))).status, 404);
    assert.equal((await spool(alien)).inventoryId, foreign);
    await assertNothingMoved();
  });

  it("prueft Eingaben (400): gleiches Lager, leere oder doppelte Auswahl, keine UUID", async () => {
    for (const over of [{ targetInventoryId: source }, { spoolIds: [] }, { spoolIds: [used, used] }, { spoolIds: ["x"] }]) {
      assert.equal((await move(owner, input(over))).status, 400, JSON.stringify(over));
    }
    await assertNothingMoved();
  });

  it("verschiebt ungeoeffnete und angefangene Spulen samt Verlauf, leert das AMS-Fach und protokolliert", async () => {
    const res = await move(editor, input());
    assert.equal(res.status, 200);
    assert.equal(res.body.data.moved, 2);
    assert.equal((await spool(unopened)).inventoryId, target);
    assert.equal((await spool(unopened)).openedAt, null);
    assert.equal((await spool(used)).remainingWeightG, 400);
    assert.equal(await prisma.spoolWeightLog.count({ where: { spoolId: used, inventoryId: target } }), 1);
    assert.equal(await slotsOf(used), 0);
    assert.equal(await prisma.auditLog.count({ where: { area: "SPOOL", entityId: { in: [unopened, used] } } }), 2);
  });

  it("merkt sich bei Cloud-Spulen das Lager des Bambu-Kontos und vergisst es bei der Rueckkehr", async () => {
    await move(owner, input());
    assert.equal((await spool(used)).bambuAccountInventoryId, source);
    assert.equal((await spool(unopened)).bambuAccountInventoryId, null);
    await move(owner, { inventoryId: target, targetInventoryId: source, spoolIds: [used] });
    assert.equal((await spool(used)).bambuAccountInventoryId, null);
  });

  it("leert das AMS-Fach auch beim Verschieben ueber 'Bearbeiten'", async () => {
    const res = await request(app).patch(`/api/spools/${used}`).set("Cookie", owner.cookie).send({ inventoryId: target });
    assert.equal(res.status, 200);
    assert.equal(await slotsOf(used), 0);
    assert.equal((await spool(used)).bambuAccountInventoryId, source);
    assert.equal(await prisma.spoolWeightLog.count({ where: { spoolId: used, inventoryId: target } }), 1);
  });

  it("leert das AMS-Fach auch bei 'alle Spulen verschieben'", async () => {
    const res = await request(app).post(`/api/inventories/${source}/move-spools`).set("Cookie", owner.cookie).send({ targetInventoryId: target });
    assert.equal(res.status, 200);
    assert.equal(await slotsOf(used), 0);
    assert.equal((await spool(used)).bambuAccountInventoryId, source);
  });
});
