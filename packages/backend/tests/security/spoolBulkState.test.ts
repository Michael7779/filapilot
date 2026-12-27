import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createCatalogEntries, createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

// Sammelaktionen aus der Listen-Ansicht: als geoeffnet markieren, archivieren, wiederherstellen.
describe("Spulen: Zustand gesammelt aendern (POST /api/spools/bulk/state)", () => {
  const app = createApp();
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let lagerA = "";
  let lagerB = "";
  let materialId = "";
  let manufacturerId = "";
  let fresh = "";
  let opened = "";

  async function spool(inventoryId: string, over: Record<string, unknown> = {}): Promise<string> {
    const data = { materialId, manufacturerId, inventoryId, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 1000, ...over };
    return (await prisma.spool.create({ data, select: { id: true } })).id;
  }
  const post = (user: TestUser | null, body: unknown) => {
    const req = request(app).post("/api/spools/bulk/state");
    return (user ? req.set("Cookie", user.cookie) : req).send(body as object);
  };
  const body = (action: string, over: Record<string, unknown> = {}) => ({ inventoryId: lagerA, spoolIds: [fresh, opened], action, ...over });
  const row = (id: string) => prisma.spool.findUniqueOrThrow({ where: { id } });
  const snapshot = async () => JSON.stringify(await prisma.spool.findMany({ orderBy: { id: "asc" } }));
  const events = async () => (await prisma.auditLog.findMany({ where: { action: "EVENT", area: "SPOOL" } })).map((entry) => entry.description);

  before(async () => {
    await resetInventoryData();
    editor = await createLoggedInUser(app, "stateeditor");
    viewer = await createLoggedInUser(app, "stateviewer");
    outsider = await createLoggedInUser(app, "stateoutsider");
    lagerA = (
      await createInventoryWithMembers("Zustand A", [
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    lagerB = (await createInventoryWithMembers("Zustand B", [{ userId: outsider.id, role: "OWNER" }])).id;
    ({ materialId, manufacturerId } = await createCatalogEntries());
  });

  beforeEach(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.spool.deleteMany();
    fresh = await spool(lagerA);
    opened = await spool(lagerA, { openedAt: new Date("2026-01-01T00:00:00.000Z") });
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("markiert nur die noch ungeoeffneten als geoeffnet", async () => {
    const res = await post(editor, body("markOpened"));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { updated: 1 });
    assert.ok((await row(fresh)).openedAt);
    assert.equal((await row(opened)).openedAt?.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal((await events()).length, 1);
    assert.match((await events())[0] ?? "", /als geöffnet markiert/);
  });

  it("archiviert und stellt wieder her", async () => {
    assert.deepEqual((await post(editor, body("archive"))).body.data, { updated: 2 });
    assert.deepEqual([(await row(fresh)).archiveReason, (await row(opened)).archiveReason], ["MANUAL", "MANUAL"]);
    assert.deepEqual((await post(editor, body("archive"))).body.data, { updated: 0 });
    assert.deepEqual((await post(editor, body("unarchive"))).body.data, { updated: 2 });
    assert.deepEqual([(await row(fresh)).archivedAt, (await row(fresh)).archiveReason], [null, null]);
    assert.equal((await events()).length, 4);
  });

  it("Anonyme (401), Fremde (404) und Betrachter (403) aendern nichts", async () => {
    const start = await snapshot();
    for (const [user, status] of [[null, 401], [outsider, 404], [viewer, 403]] as const) {
      assert.equal((await post(user, body("archive"))).status, status);
    }
    assert.equal(await snapshot(), start);
  });

  it("lehnt alles ab (404), sobald eine Spule aus einem anderen Lager dabei ist", async () => {
    const foreign = await spool(lagerB);
    const start = await snapshot();
    assert.equal((await post(editor, body("archive", { spoolIds: [fresh, foreign] }))).status, 404);
    assert.equal(await snapshot(), start);
  });

  it("lehnt ungueltige Eingaben ab (400)", async () => {
    const start = await snapshot();
    for (const input of [body("delete"), body("archive", { spoolIds: [] }), body("archive", { spoolIds: [fresh, fresh] }), body("archive", { inventoryId: "x" }), {}]) {
      assert.equal((await post(editor, input)).status, 400, JSON.stringify(input).slice(0, 200));
    }
    assert.equal(await snapshot(), start);
  });
});
