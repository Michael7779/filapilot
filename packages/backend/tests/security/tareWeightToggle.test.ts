import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createCatalogEntries, createInventoryWithMembers, createLoggedInUser, createSpoolIn, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

// Schalter je Lager "Leergewicht und Wiegen verwenden": nur Besitzer, bei "aus" weist der Server Wiegen und Leergewicht-Aenderungen ab.
describe("Lager: Leergewicht und Wiegen abschaltbar", () => {
  const app = createApp();
  let owner: TestUser;
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let lager = "";
  let other = "";
  let materialId = "";
  let manufacturerId = "";
  let spoolId = "";

  const send = (method: "patch" | "post", url: string, user: TestUser | null, body: object) => {
    const req = request(app)[method](url);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };
  const enabled = async (id: string) => (await prisma.inventory.findUniqueOrThrow({ where: { id } })).tareWeightEnabled;
  const spool = () => prisma.spool.findUniqueOrThrow({ where: { id: spoolId } });
  const switchTo = (value: boolean) => prisma.inventory.update({ where: { id: lager }, data: { tareWeightEnabled: value } });

  before(async () => {
    await resetInventoryData();
    owner = await createLoggedInUser(app, "tareowner");
    editor = await createLoggedInUser(app, "tareeditor");
    viewer = await createLoggedInUser(app, "tareviewer");
    outsider = await createLoggedInUser(app, "tareoutsider");
    lager = (
      await createInventoryWithMembers("Ohne Waage", [
        { userId: owner.id, role: "OWNER" },
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    other = (await createInventoryWithMembers("Mit Waage", [{ userId: editor.id, role: "EDITOR" }])).id;
    ({ materialId, manufacturerId } = await createCatalogEntries());
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: 250 } });
  });

  beforeEach(async () => {
    await prisma.spool.deleteMany();
    await switchTo(true);
    spoolId = (await createSpoolIn(lager)).id;
    await prisma.spool.update({ where: { id: spoolId }, data: { tareWeightG: 200, remainingWeightG: 1000 } });
  });

  after(async () => {
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: null } });
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("ist anfangs eingeschaltet; nur Besitzer schalten um, andere Aenderungen lassen den Schalter stehen", async () => {
    const url = `/api/inventories/${lager}`;
    for (const [user, status] of [[null, 401], [outsider, 404], [viewer, 403], [editor, 403]] as const) {
      assert.equal((await send("patch", url, user, { tareWeightEnabled: false })).status, status);
    }
    assert.equal(await enabled(lager), true);
    assert.equal((await send("patch", url, owner, { tareWeightEnabled: "false" })).status, 400);
    const saved = await send("patch", url, owner, { tareWeightEnabled: false });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.tareWeightEnabled, false);
    assert.equal((await send("patch", url, owner, { color: "#1D9E75" })).status, 200);
    assert.equal(await enabled(lager), false);
    const list = await request(app).get("/api/inventories").set("Cookie", editor.cookie);
    const byId = new Map(list.body.data.map((entry: { id: string; tareWeightEnabled: boolean }) => [entry.id, entry.tareWeightEnabled]));
    assert.deepEqual([byId.get(lager), byId.get(other)], [false, true]);
  });

  it("weist bei ausgeschaltetem Schalter das Wiegen ab und aendert nichts", async () => {
    await switchTo(false);
    assert.equal((await send("post", `/api/spools/${spoolId}/weigh`, editor, { measuredWeightG: 700 })).status, 409);
    assert.deepEqual([(await spool()).remainingWeightG, (await spool()).tareWeightG], [1000, 200]);
    await switchTo(true);
    assert.equal((await send("post", `/api/spools/${spoolId}/weigh`, editor, { measuredWeightG: 700 })).status, 200);
    assert.equal((await spool()).remainingWeightG, 500);
  });

  it("weist eine Massenaenderung des Leergewichts ab (400, nichts geaendert), andere Angaben gehen weiter", async () => {
    await switchTo(false);
    const body = (changes: object) => ({ inventoryId: lager, spoolIds: [spoolId], changes, overwrite: true });
    assert.equal((await send("patch", "/api/spools/bulk", editor, body({ tareWeightG: 300, location: "Regal" }))).status, 400);
    assert.deepEqual([(await spool()).tareWeightG, (await spool()).location], [200, null]);
    assert.equal((await send("patch", "/api/spools/bulk", editor, body({ location: "Regal" }))).status, 200);
    assert.deepEqual([(await spool()).tareWeightG, (await spool()).location], [200, "Regal"]);
  });

  it("gibt neuen Spulen aus der Mehrfach-Anlage dann kein Standard-Leergewicht", async () => {
    await switchTo(false);
    const res = await send("post", "/api/spools/bulk", editor, {
      inventoryId: lager,
      items: [{ manufacturerId, materialId, colorName: "Rot", initialWeightG: 1000, count: 1 }]
    });
    assert.equal(res.status, 201);
    assert.equal((await prisma.spool.findUniqueOrThrow({ where: { id: res.body.data.ids[0] } })).tareWeightG, null);
  });
});
