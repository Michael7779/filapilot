import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

describe("Wunschliste: Bestellung erledigt - Negativ-Tests und Ablauf", () => {
  const app = createApp();
  let admin: TestUser;
  let user: TestUser;
  let bambu = "";
  let other = "";

  const complete = (who: TestUser | null, body: object) => {
    const req = request(app).post("/api/wishlist/complete-order");
    return (who ? req.set("Cookie", who.cookie) : req).send(body);
  };
  const wish = async (title: string, over: Record<string, unknown> = {}): Promise<string> =>
    (await prisma.wishlistItem.create({ data: { title, inOrder: true, status: "ORDERED", manufacturerId: bambu, addedByUserId: user.id, addedByName: user.username, ...over } })).id;
  const titles = async (): Promise<string[]> => (await prisma.wishlistItem.findMany({ orderBy: { title: "asc" } })).map((item) => item.title);

  before(async () => {
    await resetInventoryData();
    await prisma.wishlistItem.deleteMany();
    await prisma.manufacturer.deleteMany();
    admin = await createLoggedInUser(app, "doneadmin", "ADMIN");
    user = await createLoggedInUser(app, "doneuser");
    bambu = (await prisma.manufacturer.create({ data: { name: "Bambu Lab" } })).id;
    other = (await prisma.manufacturer.create({ data: { name: "Anderer Hersteller" } })).id;
  });

  beforeEach(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.wishlistOrderCost.deleteMany();
  });

  after(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.wishlistOrderCost.deleteMany();
    await prisma.manufacturer.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("anonym -> 401, normaler Nutzer -> 403, nichts wird geloescht", async () => {
    const id = await wish("A");
    assert.equal((await complete(null, { itemIds: [id] })).status, 401);
    assert.equal((await complete(user, { itemIds: [id] })).status, 403);
    assert.deepEqual(await titles(), ["A"]);
  });

  it("ungueltige Eingaben -> 400", async () => {
    const id = await wish("A");
    const bad = [{}, { itemIds: [] }, { itemIds: ["keine-id"] }, { itemIds: [id], all: true }, { itemIds: Array.from({ length: 501 }, () => id) }];
    for (const body of bad) {
      assert.equal((await complete(admin, body)).status, 400);
    }
    assert.deepEqual(await titles(), ["A"]);
  });

  it("loescht nur genannte, bestellte oder erledigte Eintraege der Bestellliste samt deren Versand/Rabatt", async () => {
    const ordered = await wish("bestellt");
    const done = await wish("erledigt", { status: "DONE" });
    const open = await wish("offen", { status: "OPEN" });
    const outside = await wish("nur Wunschliste", { inOrder: false });
    await wish("nicht genannt");
    await prisma.wishlistOrderCost.createMany({ data: [{ manufacturerId: bambu, shippingCents: 490 }, { manufacturerId: other, shippingCents: 100 }] });

    const res = await complete(admin, { itemIds: [ordered, done, open, outside] });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { deleted: 2 });
    assert.deepEqual(await titles(), ["nicht genannt", "nur Wunschliste", "offen"]);
    assert.deepEqual((await prisma.wishlistOrderCost.findMany()).map((cost) => cost.manufacturerId), [other]);
    const log = await prisma.auditLog.findFirst({ where: { area: "WISHLIST", action: "DELETE" }, orderBy: { createdAt: "desc" } });
    assert.match(log?.description ?? "", /Bestellung erledigt \(2/);
  });

  it("nichts Passendes: 0 geloescht, Versand/Rabatt bleibt", async () => {
    const open = await wish("offen", { status: "OPEN" });
    await prisma.wishlistOrderCost.create({ data: { manufacturerId: bambu, shippingCents: 490 } });
    assert.deepEqual((await complete(admin, { itemIds: [open] })).body.data, { deleted: 0 });
    assert.equal(await prisma.wishlistOrderCost.count(), 1);
  });
});
