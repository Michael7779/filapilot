import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

// "Hinzugefuegt von" bestimmt Rechte, Mail-Empfaenger und Kostenanteil - deshalb streng pruefen.
describe("Wunschliste: Wunsch fuer eine andere Person - Negativ-Tests", () => {
  const app = createApp();
  let alice: TestUser;
  let bob: TestUser;
  let admin: TestUser;
  let sizzleOnly: TestUser;
  const unknownId = "00000000-0000-4000-8000-000000000000";

  before(async () => {
    await resetInventoryData();
    alice = await createLoggedInUser(app, "peoalice");
    bob = await createLoggedInUser(app, "peobob");
    admin = await createLoggedInUser(app, "peoadmin", "ADMIN");
    sizzleOnly = await createLoggedInUser(app, "peosizzle", "USER", { canUseFilament: false, canUseSizzle: true });
    await createLoggedInUser(app, "peosuper", "ADMIN", { isSuperAdmin: true, canUseFilament: false });
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const call = (method: "get" | "post" | "patch" | "delete", url: string, user: TestUser | null, body: object = {}) => {
    const req = request(app)[method](url);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };
  const stored = (id: string) => prisma.wishlistItem.findUniqueOrThrow({ where: { id }, select: { addedByUserId: true, addedByName: true } });
  const wishOf = async (user: TestUser, extra: object = {}): Promise<string> => (await call("post", "/api/wishlist", user, { title: "Wunsch", ...extra })).body.data.id;

  it("lehnt anonyme Zugriffe ab (401)", async () => {
    assert.equal((await call("get", "/api/wishlist/people", null)).status, 401);
    assert.equal((await call("post", "/api/wishlist", null, { title: "x", addedByUserId: alice.id })).status, 401);
  });

  it("ohne Freigabe der Filamentverwaltung gibt es keine Personenliste (403)", async () => {
    assert.equal((await call("get", "/api/wishlist/people", sizzleOnly)).status, 403);
  });

  it("nennt nur id und Benutzername der Konten mit Zugriff (keine E-Mail, keine Rolle, kein Hash)", async () => {
    const res = await call("get", "/api/wishlist/people", bob);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.map((person: { username: string }) => person.username), ["peoadmin", "peoalice", "peobob", "peosuper"]);
    for (const person of res.body.data) {
      assert.deepEqual(Object.keys(person).sort((a, b) => a.localeCompare(b)), ["id", "username"]);
    }
  });

  it("ein Wunsch fuer eine andere Person gehoert dieser Person - der Eintragende darf ihn danach nicht mehr aendern", async () => {
    const res = await call("post", "/api/wishlist", alice, { title: "Fuer Bob", addedByUserId: bob.id, addedByName: "Faelschung" });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.addedByUserId, bob.id);
    assert.equal(res.body.data.addedByName, "peobob");
    const id = res.body.data.id;

    assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { title: "Doch meins" })).status, 403);
    assert.equal((await call("delete", `/api/wishlist/${id}`, alice)).status, 403);
    assert.equal((await call("patch", `/api/wishlist/${id}`, bob, { title: "Von Bob" })).status, 200);

    const entry = await prisma.auditLog.findFirst({ where: { entityId: id, action: "CREATE" } });
    assert.equal(entry?.username, "peoalice");
    assert.match(entry?.description ?? "", /peobob/);
  });

  it("ohne Angabe bleibt der Eintragende selbst die Person", async () => {
    const id = await wishOf(alice);
    assert.deepEqual(await stored(id), { addedByUserId: alice.id, addedByName: "peoalice" });
  });

  it("unbekannte, nicht freigeschaltete oder unsinnige Konten werden abgewiesen (400), es entsteht kein Wunsch", async () => {
    const count = await prisma.wishlistItem.count();
    for (const addedByUserId of [unknownId, sizzleOnly.id, "admin", null, 5]) {
      const res = await call("post", "/api/wishlist", alice, { title: "Nein", addedByUserId });
      assert.equal(res.status, 400, String(addedByUserId));
    }
    assert.equal(await prisma.wishlistItem.count(), count);

    const id = await wishOf(alice);
    for (const addedByUserId of [unknownId, sizzleOnly.id]) {
      assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { addedByUserId })).status, 400);
    }
    assert.equal((await stored(id)).addedByUserId, alice.id);
  });

  it("ein fremder Nutzer kann sich einen Wunsch nicht aneignen oder ihn weiterschieben (403)", async () => {
    const id = await wishOf(alice);
    assert.equal((await call("patch", `/api/wishlist/${id}`, bob, { addedByUserId: bob.id })).status, 403);
    // Auch der Name allein hilft nicht: er wird gar nicht angenommen
    await call("patch", `/api/wishlist/${id}`, bob, { addedByName: "peobob" });
    assert.deepEqual(await stored(id), { addedByUserId: alice.id, addedByName: "peoalice" });
  });

  it("die eingetragene Person und Admins duerfen die Person wechseln; das Protokoll haelt alt und neu fest", async () => {
    const own = await wishOf(alice);
    assert.equal((await call("patch", `/api/wishlist/${own}`, alice, { addedByUserId: bob.id })).status, 200);
    assert.deepEqual(await stored(own), { addedByUserId: bob.id, addedByName: "peobob" });

    const byAdmin = await call("patch", `/api/wishlist/${own}`, admin, { addedByUserId: alice.id });
    assert.equal(byAdmin.status, 200);
    assert.equal(byAdmin.body.data.addedByName, "peoalice");

    const entry = await prisma.auditLog.findFirst({ where: { entityId: own, action: "UPDATE", username: "peoadmin" } });
    assert.match(JSON.stringify(entry?.before), /peobob/);
    assert.match(JSON.stringify(entry?.after), /peoalice/);
  });

  it("die Sammel-Aenderung nimmt keine Person an (400)", async () => {
    const id = await wishOf(alice);
    assert.equal((await call("patch", "/api/wishlist/bulk", bob, { ids: [id], status: "ORDERED", addedByUserId: bob.id })).status, 400);
    assert.equal((await stored(id)).addedByUserId, alice.id);
  });
});
