import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

interface SkippedEntry {
  itemId: string;
  reason: string;
}

describe("Wunschliste: Spulen aus der Bestellliste im Bestand anlegen - Negativ-Tests", () => {
  const app = createApp();
  let editor: TestUser;
  let wisher: TestUser;
  let viewer: TestUser;
  let stranger: TestUser;
  let editorLager = "";
  let viewerLager = "";
  let foreignLager = "";
  let manufacturerId = "";
  let otherManufacturerId = "";
  let materialId = "";
  let foreignMaterialId = "";

  const call = (method: "get" | "post", url: string, user: TestUser | null, body: object = {}) => {
    const req = request(app)[method](url);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };
  const stock = (user: TestUser | null, body: unknown) => call("post", "/api/wishlist/stock", user, body as object);
  const countSpools = (inventoryId: string): Promise<number> => prisma.spool.count({ where: { inventoryId } });

  // Legt einen Wunsch direkt an (Zustand wie nach dem Weg ueber die Wunschliste und die Bestellliste)
  async function wish(over: Record<string, unknown> = {}): Promise<string> {
    const item = await prisma.wishlistItem.create({
      data: {
        title: "Test Hersteller Test PLA Zitronengelb",
        quantity: 2,
        delivery: "REFILL",
        inOrder: true,
        unitPriceCents: 1150,
        manufacturerId,
        materialId,
        colorName: "Zitronengelb",
        colorHex: "#F7D959",
        addedByUserId: wisher.id,
        addedByName: wisher.username,
        ...over
      }
    });
    return item.id;
  }

  before(async () => {
    await resetInventoryData();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    editor = await createLoggedInUser(app, "stockeditor");
    wisher = await createLoggedInUser(app, "stockwisher");
    viewer = await createLoggedInUser(app, "stockviewer");
    stranger = await createLoggedInUser(app, "stockfremder");
    editorLager = (await createInventoryWithMembers("Editor-Lager", [{ userId: editor.id, role: "OWNER" }, { userId: wisher.id, role: "OWNER" }])).id;
    viewerLager = (await createInventoryWithMembers("Betrachter-Lager", [{ userId: editor.id, role: "VIEWER" }, { userId: viewer.id, role: "OWNER" }])).id;
    foreignLager = (await createInventoryWithMembers("Fremdes Lager", [{ userId: stranger.id, role: "OWNER" }])).id;
    manufacturerId = (await prisma.manufacturer.create({ data: { name: "Test Hersteller" } })).id;
    otherManufacturerId = (await prisma.manufacturer.create({ data: { name: "Anderer Hersteller" } })).id;
    materialId = (await prisma.material.create({ data: { name: "Test PLA", manufacturerId, printTempMinC: 190, printTempMaxC: 220, bedTempC: 60 } })).id;
    foreignMaterialId = (await prisma.material.create({ data: { name: "Fremdes PLA", manufacturerId: otherManufacturerId, printTempMinC: 190, printTempMaxC: 220, bedTempC: 60 } })).id;
  });

  after(async () => {
    await resetInventoryData();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    await prisma.$disconnect();
  });

  it("lehnt anonyme Zugriffe ab (401), Vorschau und Anlegen", async () => {
    assert.equal((await call("get", "/api/wishlist/stock-preview", null)).status, 401);
    assert.equal((await stock(null, { entries: [{ itemId: "00000000-0000-0000-0000-000000000000", inventoryId: editorLager }] })).status, 401);
  });

  it("Vorschau: nennt nur Wuensche aus der Bestellliste, die noch nicht im Bestand sind, mit Grund fuer unvollstaendige", async () => {
    await prisma.wishlistItem.deleteMany();
    const ready = await wish();
    const notInOrder = await wish({ inOrder: false });
    const stocked = await wish({ stockedAt: new Date() });
    const undecided = await wish({ delivery: "ANY" });
    const noCatalog = await wish({ manufacturerId: null, materialId: null, colorName: null, colorHex: null });
    const mismatch = await wish({ materialId: foreignMaterialId });

    const res = await call("get", "/api/wishlist/stock-preview", editor);
    assert.equal(res.status, 200);
    const reasons = new Map<string, string | null>(res.body.data.entries.map((entry: { itemId: string; blockReason: string | null }) => [entry.itemId, entry.blockReason]));
    assert.equal(reasons.get(ready), null);
    assert.equal(reasons.get(undecided), "NO_DELIVERY");
    assert.equal(reasons.get(noCatalog), "NO_CATALOG");
    assert.equal(reasons.get(mismatch), "MATERIAL_MISMATCH");
    assert.ok(!reasons.has(notInOrder));
    assert.ok(!reasons.has(stocked));
  });

  it("Vorschau: bietet nur Lager an, in denen man bearbeiten darf, und schlaegt das Lager der Person vor, die den Wunsch hatte", async () => {
    await prisma.wishlistItem.deleteMany();
    const id = await wish();
    const res = await call("get", "/api/wishlist/stock-preview", editor);
    const names = res.body.data.inventories.map((inventory: { name: string }) => inventory.name);
    assert.deepEqual(names, ["Editor-Lager"]);
    const entry = res.body.data.entries.find((candidate: { itemId: string }) => candidate.itemId === id);
    assert.equal(entry.suggestedInventoryId, editorLager);
    // Der Nutzer "viewer" gehoert nicht zum Lager des Wunschstellers (Editor-Lager) und darf dort nicht schreiben: kein Vorschlag
    const viewerRes = await call("get", "/api/wishlist/stock-preview", viewer);
    const viewerEntry = viewerRes.body.data.entries.find((candidate: { itemId: string }) => candidate.itemId === id);
    assert.equal(viewerEntry.suggestedInventoryId, null);
  });

  it("legt ungeoeffnete Spulen mit Hersteller, Material, Farbe, Lieferform, Preis und Kaufdatum an und markiert den Wunsch", async () => {
    await prisma.wishlistItem.deleteMany();
    const id = await wish({ quantity: 3 });
    const before = await countSpools(editorLager);
    const res = await stock(editor, { purchasedAt: "2026-07-15", entries: [{ itemId: id, inventoryId: editorLager }] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { created: 3, stocked: 1, skipped: [] });

    const spools = await prisma.spool.findMany({ where: { inventoryId: editorLager }, orderBy: { createdAt: "asc" } });
    assert.equal(spools.length, before + 3);
    for (const spool of spools) {
      assert.equal(spool.manufacturerId, manufacturerId);
      assert.equal(spool.materialId, materialId);
      assert.equal(spool.colorName, "Zitronengelb");
      assert.equal(spool.colorHex, "#F7D959");
      assert.equal(spool.isRefill, true);
      assert.equal(spool.purchasePriceCents, 1150);
      assert.equal(spool.openedAt, null);
      assert.equal(spool.initialWeightG, 1000);
      assert.equal(spool.remainingWeightG, 1000);
      assert.equal(spool.purchasedAt?.toISOString().slice(0, 10), "2026-07-15");
    }
    const item = await prisma.wishlistItem.findUniqueOrThrow({ where: { id } });
    assert.ok(item.stockedAt);
    assert.equal(item.status, "DONE");
  });

  it("legt denselben Wunsch nie zweimal an (zweiter Aufruf: uebersprungen, keine neue Spule)", async () => {
    await prisma.wishlistItem.deleteMany();
    const id = await wish({ quantity: 1 });
    assert.equal((await stock(editor, { purchasedAt: null, entries: [{ itemId: id, inventoryId: editorLager }] })).body.data.created, 1);
    const count = await countSpools(editorLager);
    const again = await stock(editor, { purchasedAt: null, entries: [{ itemId: id, inventoryId: editorLager }] });
    assert.equal(again.status, 200);
    assert.deepEqual(again.body.data, { created: 0, stocked: 0, skipped: [{ itemId: id, reason: "ALREADY_STOCKED" }] });
    assert.equal(await countSpools(editorLager), count);
  });

  it("gleichzeitige Aufrufe legen den Wunsch hoechstens einmal an", async () => {
    await prisma.wishlistItem.deleteMany();
    const id = await wish({ quantity: 2 });
    const before = await countSpools(editorLager);
    const body = { purchasedAt: null, entries: [{ itemId: id, inventoryId: editorLager }] };
    const results = await Promise.all([stock(editor, body), stock(editor, body), stock(editor, body)]);
    assert.ok(results.every((res) => res.status === 200));
    assert.equal(await countSpools(editorLager), before + 2);
  });

  it("ueberspringt Wuensche ohne Lieferform, ohne Katalogdaten, mit unpassendem Material, ausserhalb der Bestellliste und unbekannte", async () => {
    await prisma.wishlistItem.deleteMany();
    const undecided = await wish({ delivery: "ANY" });
    const noCatalog = await wish({ colorName: null, colorHex: null });
    const mismatch = await wish({ materialId: foreignMaterialId });
    const notInOrder = await wish({ inOrder: false });
    const unknown = "00000000-0000-4000-8000-000000000000";
    const before = await countSpools(editorLager);
    const res = await stock(editor, {
      purchasedAt: null,
      entries: [undecided, noCatalog, mismatch, notInOrder, unknown].map((itemId) => ({ itemId, inventoryId: editorLager }))
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.created, 0);
    const reasons = new Map<string, string>(res.body.data.skipped.map((entry: SkippedEntry) => [entry.itemId, entry.reason]));
    assert.equal(reasons.get(undecided), "NO_DELIVERY");
    assert.equal(reasons.get(noCatalog), "NO_CATALOG");
    assert.equal(reasons.get(mismatch), "MATERIAL_MISMATCH");
    assert.equal(reasons.get(notInOrder), "NOT_IN_ORDER");
    assert.equal(reasons.get(unknown), "NOT_FOUND");
    assert.equal(await countSpools(editorLager), before);
    assert.equal((await prisma.wishlistItem.findUniqueOrThrow({ where: { id: undecided } })).stockedAt, null);
  });

  it("Fremder im Ziel-Lager: 404 und nichts angelegt, auch wenn andere Eintraege der Anfrage gueltig sind", async () => {
    await prisma.wishlistItem.deleteMany();
    const own = await wish({ quantity: 1 });
    const other = await wish({ quantity: 1 });
    const before = await countSpools(editorLager);
    const res = await stock(editor, {
      purchasedAt: null,
      entries: [
        { itemId: own, inventoryId: editorLager },
        { itemId: other, inventoryId: foreignLager }
      ]
    });
    assert.equal(res.status, 404);
    assert.equal(await countSpools(editorLager), before);
    assert.equal(await countSpools(foreignLager), 0);
    assert.equal((await prisma.wishlistItem.findUniqueOrThrow({ where: { id: own } })).stockedAt, null);
  });

  it("Betrachter im Ziel-Lager: 403 und nichts angelegt", async () => {
    await prisma.wishlistItem.deleteMany();
    const id = await wish({ quantity: 1 });
    const res = await stock(editor, { purchasedAt: null, entries: [{ itemId: id, inventoryId: viewerLager }] });
    assert.equal(res.status, 403);
    assert.equal(await countSpools(viewerLager), 0);
    assert.equal((await prisma.wishlistItem.findUniqueOrThrow({ where: { id } })).stockedAt, null);
  });

  it("weist ungueltige Eingaben ab (400): leer, fremde Schluessel, doppelte Wuensche, kein Datum, zu viele Eintraege", async () => {
    const id = await wish({ quantity: 1 });
    const entry = { itemId: id, inventoryId: editorLager };
    assert.equal((await stock(editor, { purchasedAt: null, entries: [] })).status, 400);
    assert.equal((await stock(editor, { purchasedAt: null, entries: [{ ...entry, extra: 1 }] })).status, 400);
    assert.equal((await stock(editor, { purchasedAt: null, entries: [entry, entry] })).status, 400);
    assert.equal((await stock(editor, { purchasedAt: "morgen", entries: [entry] })).status, 400);
    assert.equal((await stock(editor, { purchasedAt: null, entries: [entry], inventoryId: editorLager })).status, 400);
    const many = Array.from({ length: 101 }, (_, index) => ({ itemId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, inventoryId: editorLager }));
    assert.equal((await stock(editor, { purchasedAt: null, entries: many })).status, 400);
  });

  it("begrenzt die Zahl der Spulen je Aufruf (400, nichts angelegt)", async () => {
    await prisma.wishlistItem.deleteMany();
    const ids = [await wish({ quantity: 120 }), await wish({ quantity: 120 })];
    const before = await countSpools(editorLager);
    const res = await stock(editor, { purchasedAt: null, entries: ids.map((itemId) => ({ itemId, inventoryId: editorLager })) });
    assert.equal(res.status, 400);
    assert.equal(await countSpools(editorLager), before);
    for (const id of ids) {
      assert.equal((await prisma.wishlistItem.findUniqueOrThrow({ where: { id } })).stockedAt, null);
    }
  });
});
