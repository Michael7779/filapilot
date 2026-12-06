import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

describe("Wunschliste: Lieferform (Spule, Nachfuellung, egal) - Negativ-Tests", () => {
  const app = createApp();
  let alice: TestUser;
  let bob: TestUser;

  before(async () => {
    await resetInventoryData();
    alice = await createLoggedInUser(app, "deliveryalice");
    bob = await createLoggedInUser(app, "deliverybob");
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
    const res = await call("post", "/api/wishlist", user, { title: "Testwunsch", ...extra });
    assert.equal(res.status, 201);
    return res.body.data.id;
  }

  it("ein neuer Wunsch ohne Angabe steht auf egal, mit Angabe auf der gewaehlten Lieferform", async () => {
    const plain = await call("post", "/api/wishlist", alice, { title: "Ohne Angabe" });
    assert.equal(plain.body.data.delivery, "ANY");
    const refill = await call("post", "/api/wishlist", alice, { title: "Nachfuellung", delivery: "REFILL" });
    assert.equal(refill.body.data.delivery, "REFILL");
    const spool = await call("post", "/api/wishlist", alice, { title: "Mit Spule", delivery: "SPOOL" });
    assert.equal(spool.body.data.delivery, "SPOOL");
  });

  it("weist eine unbekannte Lieferform ab (400) und anonyme Zugriffe (401)", async () => {
    assert.equal((await call("post", "/api/wishlist", alice, { title: "X", delivery: "BULK" })).status, 400);
    const id = await createWish(alice);
    assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { delivery: "BULK" })).status, 400);
    assert.equal((await call("patch", `/api/wishlist/${id}`, null, { delivery: "SPOOL" })).status, 401);
    assert.equal((await call("patch", "/api/wishlist/bulk", null, { ids: [id], delivery: "SPOOL" })).status, 401);
  });

  it("jeder aktive Nutzer darf die Lieferform eines fremden Wunsches setzen, ohne Inhalt zu aendern", async () => {
    const id = await createWish(alice);
    const res = await call("patch", `/api/wishlist/${id}`, bob, { delivery: "REFILL" });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.delivery, "REFILL");
    assert.equal(res.body.data.title, "Testwunsch");
    assert.equal(res.body.data.updatedByName, "deliverybob");
  });

  it("die Lieferform zusammen mit Inhalt eines fremden Wunsches wird abgelehnt (403)", async () => {
    const id = await createWish(alice);
    const res = await call("patch", `/api/wishlist/${id}`, bob, { delivery: "SPOOL", title: "Uebernommen" });
    assert.equal(res.status, 403);
    const after = await prisma.wishlistItem.findUnique({ where: { id } });
    assert.equal(after?.delivery, "ANY");
    assert.equal(after?.title, "Testwunsch");
  });

  it("ein Wunsch mit Lieferform egal kommt nicht in die Bestellliste (400), mit festgelegter Lieferform schon", async () => {
    const id = await createWish(alice);
    const refused = await call("patch", `/api/wishlist/${id}`, bob, { inOrder: true });
    assert.equal(refused.status, 400);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id } }))?.inOrder, false);

    const together = await call("patch", `/api/wishlist/${id}`, bob, { inOrder: true, delivery: "SPOOL" });
    assert.equal(together.status, 200);
    assert.equal(together.body.data.inOrder, true);
    assert.equal(together.body.data.delivery, "SPOOL");
  });

  it("ein Wunsch in der Bestellliste darf nicht zurueck auf egal gestellt werden (400)", async () => {
    const id = await createWish(alice, { delivery: "REFILL" });
    assert.equal((await call("patch", `/api/wishlist/${id}`, alice, { inOrder: true })).status, 200);
    assert.equal((await call("patch", `/api/wishlist/${id}`, bob, { delivery: "ANY" })).status, 400);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id } }))?.delivery, "REFILL");
    // aus der Bestellliste nehmen und danach auf egal stellen ist erlaubt
    assert.equal((await call("patch", `/api/wishlist/${id}`, bob, { inOrder: false, delivery: "ANY" })).status, 200);
  });

  it("alte Eintraege in der Bestellliste mit egal bleiben aenderbar (Titel speichern ist kein Wechsel auf egal)", async () => {
    const id = await createWish(alice);
    // Altbestand: vor der Lieferform war nichts festgelegt
    await prisma.wishlistItem.update({ where: { id }, data: { inOrder: true } });
    const res = await call("patch", `/api/wishlist/${id}`, alice, { title: "Umbenannt", delivery: "ANY" });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.title, "Umbenannt");
  });

  it("Sammel-Route: egal wird nicht in die Bestellliste uebernommen (400, nichts geaendert), mit Lieferform schon", async () => {
    const first = await createWish(alice);
    const second = await createWish(bob, { delivery: "REFILL" });

    const refused = await call("patch", "/api/wishlist/bulk", bob, { ids: [first, second], inOrder: true });
    assert.equal(refused.status, 400);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id: second } }))?.inOrder, false);

    const allowed = await call("patch", "/api/wishlist/bulk", bob, { ids: [first], inOrder: true, delivery: "SPOOL" });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.data.updated, 1);
    assert.equal((await prisma.wishlistItem.findUnique({ where: { id: first } }))?.delivery, "SPOOL");

    // zweiter Eintrag hat schon eine Lieferform und braucht nichts mitzuschicken
    assert.equal((await call("patch", "/api/wishlist/bulk", bob, { ids: [second], inOrder: true })).status, 200);
  });

  it("Sammel-Route: die Lieferform egal oder eine unbekannte wird als Angabe abgelehnt (400)", async () => {
    const id = await createWish(alice);
    assert.equal((await call("patch", "/api/wishlist/bulk", bob, { ids: [id], inOrder: true, delivery: "ANY" })).status, 400);
    assert.equal((await call("patch", "/api/wishlist/bulk", bob, { ids: [id], delivery: "BULK" })).status, 400);
  });
});
