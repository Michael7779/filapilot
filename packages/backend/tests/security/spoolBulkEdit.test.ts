import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import {
  createCatalogEntries,
  createInventoryWithMembers,
  createLoggedInUser,
  createPrinterIn,
  resetInventoryData,
  type TestUser
} from "../helpers/fixtures.js";

// Massenaenderung: Kaufpreis, Lagerort und Leergewicht in mehreren ausgewaehlten Spulen auf einmal setzen.
describe("Spulen: Massenaenderung (PATCH /api/spools/bulk)", () => {
  const app = createApp();
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let lagerA = "";
  let lagerB = "";
  let materialId = "";
  let manufacturerId = "";
  let empty = "";
  let filled = "";

  async function spool(inventoryId: string, over: Record<string, unknown> = {}): Promise<string> {
    const data = { materialId, manufacturerId, inventoryId, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 1000, ...over };
    return (await prisma.spool.create({ data, select: { id: true } })).id;
  }
  const patch = (user: TestUser | null, body: unknown) => {
    const req = request(app).patch("/api/spools/bulk");
    return (user ? req.set("Cookie", user.cookie) : req).send(body as object);
  };
  const body = (over: Record<string, unknown> = {}) => ({
    inventoryId: lagerA,
    spoolIds: [empty, filled],
    changes: { purchasePriceCents: 2000, location: "Regal B", tareWeightG: 250 },
    overwrite: false,
    ...over
  });
  const values = async (id: string) => {
    const row = await prisma.spool.findUniqueOrThrow({ where: { id } });
    return [row.purchasePriceCents, row.location, row.tareWeightG];
  };
  const snapshot = async () => JSON.stringify(await prisma.spool.findMany({ orderBy: { id: "asc" } }));

  before(async () => {
    await resetInventoryData();
    editor = await createLoggedInUser(app, "masseditor");
    viewer = await createLoggedInUser(app, "massviewer");
    outsider = await createLoggedInUser(app, "massoutsider");
    lagerA = (
      await createInventoryWithMembers("Masse A", [
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    lagerB = (await createInventoryWithMembers("Masse B", [{ userId: outsider.id, role: "OWNER" }])).id;
    ({ materialId, manufacturerId } = await createCatalogEntries());
  });

  beforeEach(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.printJob.deleteMany();
    await prisma.printer.deleteMany();
    await prisma.spool.deleteMany();
    empty = await spool(lagerA);
    filled = await spool(lagerA, { purchasePriceCents: 1000, location: "Alt" });
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("ergaenzt ohne Ueberschreiben nur fehlende Angaben", async () => {
    const res = await patch(editor, body());
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { updated: 2 });
    assert.deepEqual(await values(empty), [2000, "Regal B", 250]);
    assert.deepEqual(await values(filled), [1000, "Alt", 250]);
    assert.ok((await prisma.spool.findUniqueOrThrow({ where: { id: empty } })).lastModifiedAt);
    assert.equal(await prisma.auditLog.count({ where: { action: "UPDATE", area: "SPOOL" } }), 2);
  });

  it("ueberschreibt auf Wunsch auch vorhandene Werte und zaehlt nur wirklich geaenderte Spulen", async () => {
    assert.deepEqual((await patch(editor, body({ overwrite: true }))).body.data, { updated: 2 });
    assert.deepEqual(await values(filled), [2000, "Regal B", 250]);
    assert.deepEqual((await patch(editor, body({ overwrite: true }))).body.data, { updated: 0 });
  });

  it("aendert nur die genannten Felder", async () => {
    assert.equal((await patch(editor, body({ changes: { location: "Keller" }, overwrite: true }))).status, 200);
    assert.deepEqual(await values(empty), [null, "Keller", null]);
    assert.deepEqual(await values(filled), [1000, "Keller", null]);
  });

  it("traegt mit dem Preis die fehlenden Kosten frueherer Drucke nach, vorhandene bleiben", async () => {
    const printer = await createPrinterIn(lagerA);
    const job = (spoolId: string, costCents: number | null) =>
      prisma.printJob.create({ data: { printerId: printer.id, spoolId, name: "Teil", filamentUsedG: 100, startedAt: new Date(), costCents } });
    const without = await job(empty, null);
    const withCost = await job(filled, 55);
    assert.equal((await patch(editor, body({ overwrite: true }))).status, 200);
    assert.equal((await prisma.printJob.findUniqueOrThrow({ where: { id: without.id } })).costCents, 200);
    assert.equal((await prisma.printJob.findUniqueOrThrow({ where: { id: withCost.id } })).costCents, 55);
  });

  it("Anonyme (401), Fremde (404) und Betrachter (403) aendern nichts", async () => {
    const start = await snapshot();
    for (const [user, status] of [[null, 401], [outsider, 404], [viewer, 403]] as const) {
      assert.equal((await patch(user, body())).status, status);
    }
    assert.equal(await snapshot(), start);
  });

  it("lehnt alles ab (404), sobald eine Spule aus einem anderen Lager dabei ist", async () => {
    const foreign = await spool(lagerB);
    const start = await snapshot();
    assert.equal((await patch(editor, body({ spoolIds: [empty, foreign] }))).status, 404);
    assert.equal(await snapshot(), start);
  });

  it("lehnt ungueltige Eingaben ab (400)", async () => {
    const start = await snapshot();
    const invalid = [
      body({ spoolIds: [] }),
      body({ spoolIds: [empty, empty] }),
      body({ spoolIds: ["x"] }),
      body({ spoolIds: Array.from({ length: 501 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`) }),
      body({ changes: {} }),
      body({ changes: { purchasePriceCents: -1 } }),
      body({ changes: { purchasePriceCents: 1_000_001 } }),
      body({ changes: { location: "  " } }),
      body({ changes: { location: "x".repeat(61) } }),
      body({ changes: { tareWeightG: 10_001 } }),
      {}
    ];
    for (const input of invalid) {
      assert.equal((await patch(editor, input)).status, 400, JSON.stringify(input).slice(0, 200));
    }
    assert.equal(await snapshot(), start);
  });
});
