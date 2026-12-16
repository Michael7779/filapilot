import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";
import { buildOrderMail, FAKE_CITY, FAKE_ORDER_NUMBER, FAKE_PERSON, FAKE_STREET, STANDARD_ITEMS } from "../helpers/orderMail.js";

interface PreviewLine {
  materialId: string | null;
  materialName: string | null;
  colorName: string | null;
  delivery: string | null;
  unitPriceCents: number;
  quantity: number;
  leftover: number;
  problems: string[];
  matches: { itemId: string; wisherName: string; quantity: number }[];
}

describe("Wunschliste: Bestellbestaetigung uebernehmen - Negativ-Tests und Ablauf", () => {
  const app = createApp();
  let anna: TestUser;
  let ben: TestUser;
  let outsider: TestUser;
  let manufacturerId = "";
  const materials = new Map<string, string>();

  const call = (method: "post", url: string, user: TestUser | null, body: object = {}) => {
    const req = request(app)[method](url);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };
  const preview = (user: TestUser | null, content: string) => call("post", "/api/wishlist/order-import/preview", user, { content });
  const importOrder = (user: TestUser | null, body: object) => call("post", "/api/wishlist/order-import", user, body);
  const mail = (): string => buildOrderMail({ items: STANDARD_ITEMS, subtotal: "125.35", shipping: "4.90" });

  async function wish(materialName: string, colorName: string | null, over: Record<string, unknown> = {}): Promise<string> {
    const item = await prisma.wishlistItem.create({
      data: {
        title: `Bambu Lab ${materialName} ${colorName ?? ""}`.trim(),
        quantity: 1,
        manufacturerId,
        materialId: materials.get(materialName),
        colorName,
        addedByUserId: anna.id,
        addedByName: anna.username,
        ...over
      }
    });
    return item.id;
  }

  // Die Positionen der Vorschau als Eingabe der Uebernahme (wie es die Oberflaeche nach der Auswahl tut)
  function inputFrom(lines: PreviewLine[], over: { forUserId?: string | null; fixes?: Record<number, Record<string, unknown>> } = {}): object {
    return {
      orderNumber: FAKE_ORDER_NUMBER,
      orderedAt: "2026-12-05",
      shippingCents: 490,
      discountCents: 0,
      lines: lines.map((line, index) => ({
        materialId: line.materialId,
        colorName: line.colorName ?? "Schwarz",
        quantity: line.quantity,
        delivery: line.delivery ?? "SPOOL",
        unitPriceCents: line.unitPriceCents,
        forUserId: over.forUserId ?? null,
        ...over.fixes?.[index]
      }))
    };
  }

  before(async () => {
    await resetInventoryData();
    await prisma.wishlistItem.deleteMany();
    await prisma.wishlistOrderCost.deleteMany();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    anna = await createLoggedInUser(app, "importanna");
    ben = await createLoggedInUser(app, "importben");
    outsider = await createLoggedInUser(app, "importohnezugriff", "USER", { canUseFilament: false });
    manufacturerId = (await prisma.manufacturer.create({ data: { name: "Bambu Lab" } })).id;
    for (const name of ["PLA Matte", "PLA Basic", "ABS", "ASA", "PETG Basic"]) {
      materials.set(name, (await prisma.material.create({ data: { name, manufacturerId, printTempMinC: 190, printTempMaxC: 220, bedTempC: 60 } })).id);
    }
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

  it("lehnt anonyme Zugriffe ab (401), Vorschau und Uebernahme", async () => {
    assert.equal((await preview(null, mail())).status, 401);
    assert.equal((await importOrder(null, { orderNumber: FAKE_ORDER_NUMBER, lines: [] })).status, 401);
  });

  it("Vorschau: weist unbrauchbare Eingaben ab (400) und speichert nichts", async () => {
    assert.equal((await call("post", "/api/wishlist/order-import/preview", ben, {})).status, 400);
    assert.equal((await call("post", "/api/wishlist/order-import/preview", ben, { content: mail(), extra: 1 })).status, 400);
    assert.equal((await preview(ben, "")).status, 400);
    assert.equal((await preview(ben, "x".repeat(1_500_001))).status, 400);
    const unreadable = await preview(ben, "Subject: Hallo\nContent-Type: text/plain\n\nDas ist keine Bestellung.");
    assert.equal(unreadable.status, 400);
    assert.equal(unreadable.body.error.code, "VALIDATION_ERROR");
    assert.equal(await prisma.wishlistItem.count(), 0);
  });

  it("Vorschau: liest Positionen, ordnet Wuensche zu, nennt Rest und ignoriert fremde Ware - ohne persoenliche Daten", async () => {
    const matte = await wish("PLA Matte", "Zitronengelb", { inOrder: true });
    const res = await preview(ben, mail());
    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.orderNumber, FAKE_ORDER_NUMBER);
    assert.equal(data.orderedAt, "2026-12-05");
    assert.equal(data.shippingCents, 490);
    assert.equal(data.alreadyImported, false);
    // Keine Lieferform in der Variante: kein Filament, sondern Zubehoer
    assert.deepEqual(data.ignoredLines, []);
    assert.deepEqual(data.accessoryLines.map((line: { label: string }) => line.label), ["20oz Stainless Steel Tumbler"]);
    const lines: PreviewLine[] = data.lines;
    assert.deepEqual(
      lines.map((line) => [line.materialName, line.colorName, line.delivery, line.quantity, line.unitPriceCents]),
      [
        ["PLA Matte", "Zitronengelb", "REFILL", 1, 1150],
        ["PLA Basic", "Jade-Weiß", "REFILL", 2, 1150],
        ["ABS", null, "SPOOL", 3, 1300],
        ["ASA", "Schwarz", "SPOOL", 1, 2499],
        ["PETG Basic", "Gelb", "SPOOL", 1, 1300]
      ]
    );
    assert.deepEqual(lines[0]?.matches, [{ itemId: matte, wisherName: anna.username, quantity: 1 }]);
    assert.equal(lines[0]?.leftover, 0);
    assert.equal(lines[1]?.leftover, 2);
    assert.deepEqual(lines[2]?.problems, ["NO_COLOR"]);
    assert.deepEqual(data.users.map((user: { name: string }) => user.name).sort(), [anna.username, ben.username].sort());
    const text = JSON.stringify(res.body);
    for (const secret of [FAKE_PERSON, FAKE_STREET, FAKE_CITY, "erika@example.com"]) {
      assert.equal(text.includes(secret), false, secret);
    }
    assert.equal(await prisma.wishlistItem.count({ where: { orderRef: { not: null } } }), 0);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id: matte } }))?.status, "OPEN");
  });

  it("Uebernahme: ordnet Wuensche zu (bestellt, Lieferform, Preis), legt den Rest fuer die gewaehlte Person an und merkt Versand", async () => {
    const matte = await wish("PLA Matte", "Zitronengelb", { delivery: "ANY" });
    const basic = await wish("PLA Basic", "Jade-Weiß", { delivery: "REFILL", quantity: 1 });
    const foreign = await wish("PLA Basic", "Jade-Weiß", { delivery: "SPOOL" });
    const lines: PreviewLine[] = (await preview(ben, mail())).body.data.lines;
    const body = inputFrom(lines, { forUserId: anna.id, fixes: { 2: { colorName: "Schwarz" } } });
    const res = await importOrder(ben, body);
    assert.equal(res.status, 201);
    // Matte (1) + Basic-Wunsch (1) zugeordnet; Rest: Basic 1, ABS, ASA, PETG als neue Wuensche
    assert.deepEqual(res.body.data, { matched: 2, created: 4 });
    const matteAfter = await prisma.wishlistItem.findUnique({ where: { id: matte } });
    assert.equal(matteAfter?.status, "ORDERED");
    assert.equal(matteAfter?.inOrder, true);
    assert.equal(matteAfter?.delivery, "REFILL");
    assert.equal(matteAfter?.unitPriceCents, 1150);
    assert.equal(matteAfter?.orderRef, FAKE_ORDER_NUMBER);
    assert.equal(matteAfter?.updatedByName, ben.username);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id: basic } }))?.orderRef, FAKE_ORDER_NUMBER);
    // Der Wunsch mit anderer Lieferform bleibt unberuehrt
    const untouched = await prisma.wishlistItem.findUnique({ where: { id: foreign } });
    assert.equal(untouched?.orderRef, null);
    assert.equal(untouched?.status, "OPEN");
    const created = await prisma.wishlistItem.findMany({ where: { orderRef: FAKE_ORDER_NUMBER, id: { notIn: [matte, basic] } }, orderBy: { title: "asc" } });
    assert.equal(created.length, 4);
    assert.ok(created.every((item) => item.addedByUserId === anna.id && item.status === "ORDERED" && item.inOrder));
    const abs = created.find((item) => item.title.includes("ABS"));
    assert.equal(abs?.quantity, 3);
    assert.equal(abs?.colorName, "Schwarz");
    assert.equal(abs?.colorHex, "#000000");
    assert.equal(abs?.unitPriceCents, 1300);
    assert.equal(abs?.orderedAt?.toISOString().slice(0, 10), "2026-12-05");
    const costs = await prisma.wishlistOrderCost.findUnique({ where: { manufacturerId } });
    assert.equal(costs?.shippingCents, 490);
    assert.equal(await prisma.auditLog.count({ where: { area: "WISHLIST", description: { contains: FAKE_ORDER_NUMBER } } }), 1);
  });

  it("Uebernahme: dieselbe Bestellnummer nur einmal (409), auch bei gleichzeitigen Aufrufen", async () => {
    const lines: PreviewLine[] = (await preview(ben, mail())).body.data.lines;
    const body = inputFrom(lines, { fixes: { 2: { colorName: "Schwarz" } } });
    const results = await Promise.all([importOrder(ben, body), importOrder(anna, body), importOrder(ben, body)]);
    assert.deepEqual(results.map((res) => res.status).sort(), [201, 409, 409]);
    const total = await prisma.wishlistItem.count({ where: { orderRef: FAKE_ORDER_NUMBER } });
    assert.equal(total, 5);
    const again = await importOrder(ben, body);
    assert.equal(again.status, 409);
    assert.equal(again.body.error.code, "CONFLICT");
    assert.equal((await preview(ben, mail())).body.data.alreadyImported, true);
    assert.equal(await prisma.wishlistItem.count({ where: { orderRef: FAKE_ORDER_NUMBER } }), 5);
  });

  it("Uebernahme: ein Wunsch dient nur einer Bestellung", async () => {
    const id = await wish("PLA Matte", "Zitronengelb");
    const lines: PreviewLine[] = (await preview(ben, mail())).body.data.lines.slice(0, 1);
    assert.equal((await importOrder(ben, { ...inputFrom(lines), orderNumber: "EN000000000000000002" })).status, 201);
    assert.equal((await importOrder(ben, { ...inputFrom(lines), orderNumber: "EN000000000000000003" })).status, 201);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id } }))?.orderRef, "EN000000000000000002");
    assert.equal(await prisma.wishlistItem.count({ where: { orderRef: "EN000000000000000003" } }), 1);
  });

  it("Uebernahme: ein erledigter oder schon im Bestand angelegter Wunsch wird nie zugeordnet", async () => {
    const done = await wish("PLA Matte", "Zitronengelb", { status: "DONE" });
    const stocked = await wish("PLA Matte", "Zitronengelb", { stockedAt: new Date() });
    const lines: PreviewLine[] = (await preview(ben, mail())).body.data.lines.slice(0, 1);
    assert.deepEqual(lines[0]?.matches, []);
    const res = await importOrder(ben, inputFrom(lines));
    assert.deepEqual(res.body.data, { matched: 0, created: 1 });
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id: done } }))?.orderRef, null);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id: stocked } }))?.orderRef, null);
  });

  it("Uebernahme: weist ungueltige Eingaben ab (400) und legt dann nichts an", async () => {
    const lines: PreviewLine[] = (await preview(ben, mail())).body.data.lines.slice(0, 1);
    const good = inputFrom(lines) as { lines: Record<string, unknown>[] };
    const cases: object[] = [
      { ...good, orderNumber: "x" },
      { ...good, orderNumber: "EN 1; DROP" },
      { ...good, extra: true },
      { ...good, lines: [] },
      { ...good, lines: [{ ...good.lines[0], quantity: 0 }] },
      { ...good, lines: [{ ...good.lines[0], quantity: 1000 }] },
      { ...good, lines: [{ ...good.lines[0], delivery: "ANY" }] },
      { ...good, lines: [{ ...good.lines[0], unitPriceCents: -1 }] },
      { ...good, lines: [{ ...good.lines[0], unitPriceCents: 2_000_000 }] },
      { ...good, lines: [{ ...good.lines[0], materialId: "kein-uuid" }] },
      { ...good, lines: [{ ...good.lines[0], unbekannt: 1 }] },
      { ...good, orderedAt: "heute" },
      { ...good, lines: Array.from({ length: 101 }, () => good.lines[0]) }
    ];
    for (const body of cases) {
      assert.equal((await importOrder(ben, body)).status, 400, JSON.stringify(body).slice(0, 80));
    }
    assert.equal(await prisma.wishlistItem.count(), 0);
  });

  it("Uebernahme: unbekanntes Material oder Konto ohne Filament-Zugriff -> 400, nichts wird angelegt (alles oder nichts)", async () => {
    const lines: PreviewLine[] = (await preview(ben, mail())).body.data.lines.slice(0, 2);
    const missingMaterial = inputFrom(lines, { fixes: { 1: { materialId: "00000000-0000-4000-8000-000000000000" } } });
    assert.equal((await importOrder(ben, missingMaterial)).status, 400);
    assert.equal(await prisma.wishlistItem.count(), 0);
    const noAccess = await importOrder(ben, inputFrom(lines, { forUserId: outsider.id }));
    assert.equal(noAccess.status, 400);
    const unknownUser = await importOrder(ben, inputFrom(lines, { forUserId: "00000000-0000-4000-8000-000000000000" }));
    assert.equal(unknownUser.status, 400);
    assert.equal(await prisma.wishlistItem.count(), 0);
    assert.equal(await prisma.wishlistOrderCost.count(), 0);
  });
});
