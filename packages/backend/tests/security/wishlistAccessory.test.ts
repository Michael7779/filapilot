import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

const SHOP_URL = "https://eu.store.bambulab.com/de/products/activated-carbon-air-filter-x1-p1-series";

describe("Wunschliste: Zubehoer und Ersatzteile - Negativ-Tests", () => {
  const app = createApp();
  let alice: TestUser;
  let bob: TestUser;
  let manufacturerId: string;
  let materialId: string;

  before(async () => {
    await resetInventoryData();
    alice = await createLoggedInUser(app, "accessoryalice");
    bob = await createLoggedInUser(app, "accessorybob");
    manufacturerId = (await prisma.manufacturer.create({ data: { name: "Zubehoer GmbH" } })).id;
    materialId = (await prisma.material.create({ data: { name: "Zubehoer-PLA", printTempMinC: 190, printTempMaxC: 230, bedTempC: 60 } })).id;
  });

  after(async () => {
    await prisma.wishlistItem.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const call = (method: "get" | "post" | "patch" | "delete", url: string, user: TestUser | null, body: object = {}) => {
    const req = request(app)[method](url);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };

  async function createWish(user: TestUser, extra: object = {}): Promise<string> {
    const res = await call("post", "/api/wishlist", user, { title: "Aktivkohlefilter", ...extra });
    assert.equal(res.status, 201);
    return res.body.data.id;
  }

  const stored = (id: string) => prisma.wishlistItem.findUnique({ where: { id } });

  it("legt Zubehoer mit Shop-Link an; ohne Angabe ist ein Wunsch Filament ohne Link", async () => {
    const accessory = await call("post", "/api/wishlist", alice, { title: "Filter", kind: "ACCESSORY", shopUrl: SHOP_URL, manufacturerId });
    assert.equal(accessory.status, 201);
    assert.equal(accessory.body.data.kind, "ACCESSORY");
    assert.equal(accessory.body.data.shopUrl, SHOP_URL);
    const filament = await call("post", "/api/wishlist", alice, { title: "Filament" });
    assert.equal(filament.body.data.kind, "FILAMENT");
    assert.equal(filament.body.data.shopUrl, null);
  });

  it("anonym 401", async () => {
    assert.equal((await call("post", "/api/wishlist", null, { title: "X", kind: "ACCESSORY" })).status, 401);
  });

  it("weist gefaehrliche oder unbrauchbare Links ab (400), auch beim Aendern", async () => {
    // Absichtlich gefaehrliche Eingaben: der Test belegt, dass sie abgewiesen werden.
    /* eslint-disable sonarjs/code-eval, sonarjs/no-clear-text-protocols */
    const bad = [
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "http://eu.store.bambulab.com/de/products/x",
      "https://benutzer:geheim@example.com/x",
      "eu.store.bambulab.com/de/products/x",
      `https://example.com/${"a".repeat(600)}`
    ];
    /* eslint-enable sonarjs/code-eval, sonarjs/no-clear-text-protocols */
    const id = await createWish(alice, { kind: "ACCESSORY" });
    for (const shopUrl of bad) {
      assert.equal((await call("post", "/api/wishlist", alice, { title: "X", kind: "ACCESSORY", shopUrl })).status, 400, shopUrl);
      assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { shopUrl })).status, 400, shopUrl);
    }
    assert.equal((await stored(id))?.shopUrl, null);
  });

  it("Zubehoer hat weder Material noch Farbe noch Lieferform, Filament keinen Shop-Link (400)", async () => {
    for (const extra of [{ materialId }, { colorName: "Rot", colorHex: "#FF0000" }, { delivery: "SPOOL" }]) {
      assert.equal((await call("post", "/api/wishlist", alice, { title: "X", kind: "ACCESSORY", ...extra })).status, 400, JSON.stringify(extra));
    }
    assert.equal((await call("post", "/api/wishlist", alice, { title: "X", shopUrl: SHOP_URL })).status, 400);
    assert.equal((await call("post", "/api/wishlist", alice, { title: "X", kind: "SOMETHING" })).status, 400);

    const id = await createWish(alice, { kind: "ACCESSORY" });
    for (const extra of [{ materialId }, { colorName: "Rot" }, { colorHex: "#FF0000" }, { delivery: "REFILL" }]) {
      assert.equal((await call("patch", `/api/wishlist/${id}`, alice, extra)).status, 400, JSON.stringify(extra));
    }
    assert.equal((await stored(id))?.materialId, null);
    assert.equal((await stored(id))?.delivery, "ANY");
  });

  it("Art und Link eines fremden Wunsches aendert nur Ersteller oder Admin (403)", async () => {
    const id = await createWish(alice, { kind: "ACCESSORY", shopUrl: SHOP_URL });
    assert.equal((await call("patch", `/api/wishlist/${id}`, bob, { shopUrl: "https://example.com/boese" })).status, 403);
    assert.equal((await call("patch", `/api/wishlist/${id}`, bob, { kind: "FILAMENT", shopUrl: null })).status, 403);
    assert.equal((await stored(id))?.shopUrl, SHOP_URL);
    assert.equal((await stored(id))?.kind, "ACCESSORY");
  });

  it("Zubehoer kommt ohne Lieferform in die Bestellliste, einzeln und ueber die Sammel-Route", async () => {
    const single = await createWish(alice, { kind: "ACCESSORY" });
    assert.equal((await call("patch", `/api/wishlist/${single}`, bob, { inOrder: true })).status, 200);
    const other = await createWish(alice, { kind: "ACCESSORY" });
    assert.equal((await call("patch", "/api/wishlist/bulk", bob, { ids: [other], inOrder: true })).status, 200);
    assert.equal((await stored(other))?.inOrder, true);
  });

  it("ein Fremder kann Zubehoer keine Lieferform geben (400, nichts geaendert)", async () => {
    const accessory = await createWish(alice, { kind: "ACCESSORY" });
    const filament = await createWish(alice);
    assert.equal((await call("patch", `/api/wishlist/${accessory}`, bob, { delivery: "SPOOL" })).status, 400);
    assert.equal((await call("patch", "/api/wishlist/bulk", bob, { ids: [filament, accessory], inOrder: true, delivery: "SPOOL" })).status, 400);
    assert.equal((await stored(accessory))?.delivery, "ANY");
    assert.equal((await stored(filament))?.inOrder, false);
  });

  it("Wechsel der Art: Zubehoer in der Bestellliste wird nicht ohne Lieferform zu Filament (400)", async () => {
    const id = await createWish(alice, { kind: "ACCESSORY", shopUrl: SHOP_URL });
    await call("patch", `/api/wishlist/${id}`, alice, { inOrder: true });
    assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { kind: "FILAMENT", shopUrl: null })).status, 400);
    assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { kind: "FILAMENT", shopUrl: null, delivery: "SPOOL" })).status, 200);
    // und zurueck: Filament in der Bestellliste darf Zubehoer werden, die Lieferform faellt dabei weg
    const back = await call("patch", `/api/wishlist/${id}`, alice, { kind: "ACCESSORY", delivery: "ANY", materialId: null, colorName: null, colorHex: null });
    assert.equal(back.status, 200);
    assert.equal(back.body.data.delivery, "ANY");
  });

  it("Wechsel zu Zubehoer verlangt, Material, Farbe und Lieferform zu entfernen (400)", async () => {
    const id = await createWish(alice, { manufacturerId, materialId, colorName: "Rot", colorHex: "#FF0000", delivery: "SPOOL" });
    assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { kind: "ACCESSORY" })).status, 400);
    assert.equal((await stored(id))?.kind, "FILAMENT");
  });

  it("aus Zubehoer entstehen keine Spulen", async () => {
    const inventoryId = (await createInventoryWithMembers("Zubehoer-Lager", [{ userId: alice.id, role: "OWNER" }])).id;
    const id = await createWish(alice, { kind: "ACCESSORY", manufacturerId });
    await call("patch", `/api/wishlist/${id}`, alice, { inOrder: true });
    const preview = await call("get", "/api/wishlist/stock-preview", alice);
    assert.equal(preview.status, 200);
    assert.ok(!preview.body.data.entries.some((entry: { itemId: string }) => entry.itemId === id));
    const before = await prisma.spool.count();
    const res = await call("post", "/api/wishlist/stock", alice, { entries: [{ itemId: id, inventoryId }], purchasedAt: null });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.created, 0);
    assert.equal(await prisma.spool.count(), before);
    assert.equal((await stored(id))?.stockedAt, null);
  });
});
