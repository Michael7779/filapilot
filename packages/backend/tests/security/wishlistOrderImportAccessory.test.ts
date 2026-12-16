import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";
import { buildOrderMail, FAKE_ORDER_NUMBER } from "../helpers/orderMail.js";

// Zubehoer und Geschenke aus der Bestellbestaetigung
describe("Wunschliste: Zubehoer aus der Bestellbestaetigung - Negativ-Tests und Ablauf", () => {
  const app = createApp();
  let anna: TestUser;
  let ben: TestUser;
  let outsider: TestUser;
  let manufacturerId = "";
  let materialId = "";

  const items = [
    { title: "PLA Basic", quantity: 1, variant: "Schwarz (10101) / Filament mit Spule / 1 kg", paid: "10.00" },
    { title: "Activated Carbon Air Filter - X1/P1 Series", quantity: 2, variant: "X1 Serie und P1S", paid: "13.98" },
    { title: "Silicone Tubes", quantity: 1, variant: "8x12mm Transparent 2m (1 Stk.) - RC004", paid: "6.21" },
    { title: "PLA Basic", quantity: 1, variant: "Rot (10200) / Filament mit Spule / 1 kg", paid: "0.00", gift: true }
  ];
  const mail = (): string => buildOrderMail({ items, subtotal: "30.19", shipping: "4.90" });

  const post = (url: string, user: TestUser | null, body: object) => {
    const req = request(app).post(url);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };
  const preview = async (user: TestUser) => (await post("/api/wishlist/order-import/preview", user, { content: mail() })).body.data;
  const importOrder = (user: TestUser | null, body: object) => post("/api/wishlist/order-import", user, { orderNumber: FAKE_ORDER_NUMBER, orderedAt: "2026-12-05", ...body });
  const filamentLine = { materialId: "", colorName: "Schwarz", quantity: 1, delivery: "SPOOL", unitPriceCents: 1000 };
  const accessory = (over: object = {}) => ({ itemId: null, title: "Silicone Tubes", quantity: 1, unitPriceCents: 621, ...over });
  const stored = (id: string) => prisma.wishlistItem.findUniqueOrThrow({ where: { id } });

  async function accessoryWish(title: string, over: object = {}): Promise<string> {
    const item = await prisma.wishlistItem.create({ data: { kind: "ACCESSORY", title, quantity: 1, addedByUserId: anna.id, addedByName: anna.username, ...over } });
    return item.id;
  }

  before(async () => {
    await resetInventoryData();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    anna = await createLoggedInUser(app, "accanna");
    ben = await createLoggedInUser(app, "accben");
    outsider = await createLoggedInUser(app, "accohne", "USER", { canUseFilament: false });
    manufacturerId = (await prisma.manufacturer.create({ data: { name: "Bambu Lab" } })).id;
    materialId = (await prisma.material.create({ data: { name: "PLA Basic", manufacturerId, printTempMinC: 190, printTempMaxC: 220, bedTempC: 60 } })).id;
    filamentLine.materialId = materialId;
  });

  beforeEach(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.wishlistOrderCost.deleteMany();
  });

  after(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.wishlistOrderCost.deleteMany();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("anonym -> 401", async () => {
    assert.equal((await importOrder(null, { lines: [], accessories: [accessory()] })).status, 401);
  });

  it("Vorschau: Zubehoer mit Preis und passendem Wunsch (auch bei Schraegstrich/Mehrzahl), Geschenk markiert", async () => {
    const filter = await accessoryWish("Activated Carbon Air Filter X1 P1 Series", { quantity: 2, inOrder: true });
    const tube = await accessoryWish("Silicone Tube");
    const data = await preview(ben);
    assert.deepEqual(
      data.accessoryLines.map((line: { label: string; unitPriceCents: number; suggestedItemId: string | null; gift: boolean }) => [line.label, line.unitPriceCents, line.suggestedItemId, line.gift]),
      [["Activated Carbon Air Filter - X1/P1 Series", 699, filter, false], ["Silicone Tubes", 621, tube, false]]
    );
    assert.deepEqual(data.lines.map((line: { gift: boolean }) => line.gift), [false, true]);
    assert.equal(data.accessoryWishes.length, 2);
    assert.equal(data.accessoriesImported, false);
    assert.deepEqual(data.ignoredLines, []);
  });

  it("Uebernahme: ordnet den gewaehlten Zubehoer-Wunsch zu (Preis, bestellt) und legt fuer den Rest neue an", async () => {
    const filter = await accessoryWish("Filter", { quantity: 1 });
    const res = await importOrder(ben, {
      lines: [filamentLine],
      accessories: [accessory({ itemId: filter, title: "Activated Carbon Air Filter", quantity: 2, unitPriceCents: 699 }), accessory({ forUserId: anna.id })]
    });
    assert.equal(res.status, 201);
    const claimed = await stored(filter);
    assert.deepEqual([claimed.unitPriceCents, claimed.status, claimed.inOrder, claimed.orderRef, claimed.manufacturerId], [699, "ORDERED", true, FAKE_ORDER_NUMBER, manufacturerId]);
    const rest = await prisma.wishlistItem.findMany({ where: { kind: "ACCESSORY", id: { not: filter } }, orderBy: { title: "asc" } });
    assert.deepEqual(rest.map((item) => [item.title, item.quantity, item.addedByName, item.unitPriceCents]), [["Activated Carbon Air Filter", 1, "accben", 699], ["Silicone Tubes", 1, "accanna", 621]]);
  });

  it("Uebernahme: Filament-Wunsch, fremde Bestellung, zu grosse Menge oder doppelt genannt -> 400, nichts wird angelegt", async () => {
    const filament = (await prisma.wishlistItem.create({ data: { title: "Filament", quantity: 1, addedByName: "accanna", materialId, colorName: "Blau" } })).id;
    const taken = await accessoryWish("Vergeben", { orderRef: "ANDERE000000001", inOrder: true });
    const big = await accessoryWish("Gross", { quantity: 3 });
    const open = await accessoryWish("Offen");
    const bad = [[accessory({ itemId: filament })], [accessory({ itemId: taken })], [accessory({ itemId: big })], [accessory({ itemId: open }), accessory({ itemId: open })]];
    for (const accessories of bad) {
      assert.equal((await importOrder(ben, { lines: [], accessories })).status, 400);
    }
    assert.equal(await prisma.wishlistItem.count(), 4);
    assert.equal((await stored(open)).orderRef, null);
    assert.equal((await stored(filament)).orderRef, null);
  });

  it("Uebernahme: ungueltige Eingaben (fremde Schluessel, leer, Konto ohne Zugriff) -> 400", async () => {
    assert.equal((await importOrder(ben, { lines: [], accessories: [] })).status, 400);
    assert.equal((await importOrder(ben, { lines: [], accessories: [accessory({ status: "DONE" })] })).status, 400);
    assert.equal((await importOrder(ben, { lines: [], accessories: [accessory({ forUserId: outsider.id })] })).status, 400);
    assert.equal(await prisma.wishlistItem.count(), 0);
  });

  it("Nachholen: schon uebernommene Bestellung nimmt Zubehoer genau einmal an - ohne Filament, ohne Versand", async () => {
    assert.equal((await importOrder(ben, { lines: [filamentLine], shippingCents: 490 })).status, 201);
    assert.equal((await preview(ben)).alreadyImported, true);
    assert.equal((await preview(ben)).accessoriesImported, false);
    assert.equal((await importOrder(ben, { lines: [filamentLine], accessories: [accessory()] })).status, 409);

    assert.equal((await importOrder(ben, { lines: [], accessories: [accessory()], shippingCents: 490 })).status, 201);
    const cost = await prisma.wishlistOrderCost.findUniqueOrThrow({ where: { manufacturerId } });
    assert.equal(cost.shippingCents, 490);
    assert.equal((await preview(ben)).accessoriesImported, true);
    assert.equal((await importOrder(ben, { lines: [], accessories: [accessory()] })).status, 409);
    assert.equal(await prisma.wishlistItem.count({ where: { kind: "ACCESSORY" } }), 1);
  });
});
