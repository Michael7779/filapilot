import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createCatalogEntries, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

// "Wunschliste leeren" loescht die Wuensche ALLER - nur Admins.
describe("Wunschliste leeren - Negativ-Tests", () => {
  const app = createApp();
  let alice: TestUser;
  let admin: TestUser;
  let sizzleAdmin: TestUser;

  before(async () => {
    await resetInventoryData();
    alice = await createLoggedInUser(app, "clralice");
    admin = await createLoggedInUser(app, "clradmin", "ADMIN");
    sizzleAdmin = await createLoggedInUser(app, "clrsizzle", "ADMIN", { canUseFilament: false, canUseSizzle: true });
  });

  beforeEach(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.wishlistOrderCost.deleteMany();
    const { manufacturerId } = await createCatalogEntries();
    await prisma.wishlistItem.createMany({
      data: [
        { title: "Offen", addedByName: "clralice", addedByUserId: alice.id, quantity: 2, manufacturerId },
        { title: "Bestellt", addedByName: "clradmin", addedByUserId: admin.id, status: "ORDERED", inOrder: true }
      ]
    });
    await prisma.wishlistOrderCost.create({ data: { manufacturerId, shippingCents: 500, updatedByName: "clralice" } });
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const clear = (user: TestUser | null) => {
    const req = request(app).delete("/api/wishlist/all");
    return user ? req.set("Cookie", user.cookie) : req;
  };
  const left = async (): Promise<[number, number]> => [await prisma.wishlistItem.count(), await prisma.wishlistOrderCost.count()];

  it("anonym -> 401, nichts wird geloescht", async () => {
    assert.equal((await clear(null)).status, 401);
    assert.deepEqual(await left(), [2, 1]);
  });

  it("ein normaler Nutzer darf nicht alles loeschen (403)", async () => {
    assert.equal((await clear(alice)).status, 403);
    assert.deepEqual(await left(), [2, 1]);
  });

  it("ein Admin ohne Freigabe der Filamentverwaltung darf es nicht (403)", async () => {
    assert.equal((await clear(sizzleAdmin)).status, 403);
    assert.deepEqual(await left(), [2, 1]);
  });

  it("ein Admin leert alles samt Nebenkosten; das Protokoll nennt jeden geloeschten Wunsch mit Person", async () => {
    const res = await clear(admin);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { deleted: 2 });
    assert.deepEqual(await left(), [0, 0]);
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { area: "WISHLIST", action: "DELETE", username: "clradmin" }, orderBy: { createdAt: "desc" } });
    const before = JSON.stringify(entry.before);
    assert.match(entry.description, /2/);
    assert.ok(before.includes("2x Offen (clralice)"));
    assert.ok(before.includes("Bestellt"));
  });

  it("eine leere Liste meldet 0 und schreibt keinen Protokoll-Eintrag", async () => {
    await prisma.wishlistItem.deleteMany();
    const count = await prisma.auditLog.count();
    assert.deepEqual((await clear(admin)).body.data, { deleted: 0 });
    assert.equal(await prisma.auditLog.count(), count);
  });
});
