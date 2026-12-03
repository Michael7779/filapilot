import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createCatalogEntries, createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

// Standardwerte: Leergewicht je Hersteller (nur Admin), Lagerort je Lager (nur Besitzer), Anwendung bei der Mehrfach-Anlage.
describe("Standardwerte fuer neue Spulen", () => {
  const app = createApp();
  let admin: TestUser;
  let owner: TestUser;
  let editor: TestUser;
  let lager = "";
  let materialId = "";
  let manufacturerId = "";

  const send = (method: "patch" | "post", url: string, user: TestUser, body: object) => request(app)[method](url).set("Cookie", user.cookie).send(body);
  const manufacturer = () => prisma.manufacturer.findUniqueOrThrow({ where: { id: manufacturerId } });
  const inventory = () => prisma.inventory.findUniqueOrThrow({ where: { id: lager } });
  const bulk = (over: object = {}, itemOver: object = {}) => ({
    inventoryId: lager,
    items: [{ manufacturerId, materialId, colorName: "Rot", initialWeightG: 1000, count: 1, ...itemOver }],
    ...over
  });

  before(async () => {
    await resetInventoryData();
    admin = await createLoggedInUser(app, "defadmin", "ADMIN");
    owner = await createLoggedInUser(app, "defowner");
    editor = await createLoggedInUser(app, "defeditor");
    lager = (
      await createInventoryWithMembers("Standard-Lager", [
        { userId: owner.id, role: "OWNER" },
        { userId: editor.id, role: "EDITOR" }
      ])
    ).id;
    ({ materialId, manufacturerId } = await createCatalogEntries());
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: null } });
  });

  after(async () => {
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: null } });
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("nur Admins setzen das Standard-Leergewicht; ein Umbenennen ohne Angabe laesst es stehen", async () => {
    const url = `/api/manufacturers/${manufacturerId}`;
    assert.equal((await send("patch", url, editor, { name: "Test Hersteller", defaultTareWeightG: 250 })).status, 403);
    assert.equal((await manufacturer()).defaultTareWeightG, null);
    const saved = await send("patch", url, admin, { name: "Test Hersteller", defaultTareWeightG: 250 });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.defaultTareWeightG, 250);
    assert.equal((await send("patch", url, admin, { name: "Test Hersteller" })).status, 200);
    assert.equal((await manufacturer()).defaultTareWeightG, 250);
    for (const value of [-1, 10_001, 2.5, "250"]) {
      assert.equal((await send("patch", url, admin, { name: "Test Hersteller", defaultTareWeightG: value })).status, 400, String(value));
    }
    assert.equal((await send("patch", url, admin, { name: "Test Hersteller", defaultTareWeightG: null })).status, 200);
    assert.equal((await manufacturer()).defaultTareWeightG, null);
  });

  it("nur Besitzer setzen den Standard-Lagerort; eine andere Aenderung laesst ihn stehen", async () => {
    const url = `/api/inventories/${lager}`;
    assert.equal((await send("patch", url, editor, { defaultLocation: "Regal A" })).status, 403);
    assert.equal((await inventory()).defaultLocation, null);
    const saved = await send("patch", url, owner, { defaultLocation: " Regal A " });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.defaultLocation, "Regal A");
    assert.equal((await send("patch", url, owner, { color: "#1D9E75" })).status, 200);
    assert.equal((await inventory()).defaultLocation, "Regal A");
    assert.equal((await send("patch", url, owner, { defaultLocation: "x".repeat(61) })).status, 400);
    const list = await request(app).get("/api/inventories").set("Cookie", editor.cookie);
    assert.equal(list.body.data.find((entry: { id: string }) => entry.id === lager).defaultLocation, "Regal A");
    assert.equal((await send("patch", url, owner, { defaultLocation: "" })).status, 200);
    assert.equal((await inventory()).defaultLocation, null);
  });

  it("gibt bei der Mehrfach-Anlage das Standard-Leergewicht des Herstellers und das Kaufdatum mit", async () => {
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: 250 } });
    const res = await send("post", "/api/spools/bulk", editor, bulk({ purchasedAt: "2026-12-01" }));
    assert.equal(res.status, 201);
    const created = await prisma.spool.findUniqueOrThrow({ where: { id: res.body.data.ids[0] } });
    assert.deepEqual([created.tareWeightG, created.purchasedAt?.toISOString()], [250, "2026-12-01T00:00:00.000Z"]);
  });

  it("lehnt bei der Mehrfach-Anlage ein unsinniges Kaufdatum ab (400)", async () => {
    const count = await prisma.spool.count();
    for (const purchasedAt of ["gestern", "2026-13-40", "2026-02-30", 12345]) {
      assert.equal((await send("post", "/api/spools/bulk", editor, bulk({ purchasedAt }))).status, 400, String(purchasedAt));
    }
    assert.equal(await prisma.spool.count(), count);
  });
});
