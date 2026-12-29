import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createCatalogEntries, createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";
import { allowUsers, close, grant, listen, pair, resetPeerData, type Pairing } from "../helpers/peerSetup.js";

// Sammelbestellung ueber verbundene Installationen. In den Tests ist dieselbe Instanz beides; "eigene" Wuensche von anna liegen
// unter ihrem Konto, ihre Wuensche beim Gastgeber unter ihrem Gastkonto.
describe("Sammelbestellung ueber Verbindungen - Negativ-Tests", () => {
  const app = createApp();
  let server: Server;
  let url = "";
  let admin: TestUser;
  let member: TestUser;
  let anna: TestUser;
  let pairing: Pairing;
  let guestId = "";
  let manufacturerId = "";
  let materialId = "";
  let ownInventory = "";
  let foreignInventory = "";

  type Method = "get" | "post" | "put" | "patch" | "delete";
  const remote = (method: Method, path: string, body: object = {}) => request(app)[method](`/api/remote/${pairing.clientId}${path}`).set("Cookie", anna.cookie).send(body);
  const local = (method: Method, path: string, user: TestUser, body: object = {}) => request(app)[method](path).set("Cookie", user.cookie).send(body);
  const group = (path: string, body: object, user: TestUser = anna) => local("post", `/api/group-order/${pairing.clientId}${path}`, user, body);

  const wish = (addedByUserId: string, addedByName: string, extra: object = {}) =>
    prisma.wishlistItem.create({
      data: { title: "PLA Rot", quantity: 2, addedByUserId, addedByName, manufacturerId, materialId, colorName: "Rot", colorHex: "#ff0000", delivery: "SPOOL", ...extra }
    });

  before(async () => {
    await resetPeerData();
    await resetInventoryData();
    await prisma.sizzleProduct.deleteMany();
    ({ server, url } = await listen(app));
    admin = await createLoggedInUser(app, "orderadmin", "ADMIN", { isSuperAdmin: true, canUseSizzle: true });
    member = await createLoggedInUser(app, "ordermember", "USER", { canUseSizzle: true });
    anna = await createLoggedInUser(app, "orderanna", "USER", { canUseSizzle: true });
    ({ manufacturerId, materialId } = await createCatalogEntries());
    ownInventory = (await createInventoryWithMembers("Zuhause", [{ userId: anna.id, role: "OWNER" }])).id;
    foreignInventory = (await createInventoryWithMembers("Anderes", [{ userId: member.id, role: "OWNER" }])).id;
    pairing = await pair(app, admin, url);
    await allowUsers(app, admin, pairing, [anna]);
    guestId = (await prisma.peerPerson.findFirstOrThrow({ where: { connectionId: pairing.hostId } })).userId;
  });

  beforeEach(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.sizzleWish.deleteMany();
    await grant(app, admin, pairing, anna, { filamentOrder: true, sizzleOrder: true });
  });

  after(async () => {
    await close(server);
    await resetPeerData();
    await resetInventoryData();
    await prisma.sizzleProduct.deleteMany();
  });

  it("ist ohne Freigabe der Sammelbestellung gesperrt", async () => {
    await grant(app, admin, pairing, anna, {});
    assert.equal((await remote("get", "/wishlist")).status, 403);
    assert.equal((await remote("get", "/sizzle/wishes")).status, 403);
  });

  it("zeigt Gaesten keine Kontenliste, sondern nur den eigenen Eintrag", async () => {
    const res = await remote("get", "/wishlist/people");
    assert.deepEqual(res.body.data.map((entry: { id: string }) => entry.id), [guestId]);
    assert.ok(!JSON.stringify(res.body).includes("ordermember"));
  });

  it("traegt Wuensche eines Gasts unter seinem Namen ein und nie fuer andere", async () => {
    const created = await remote("post", "/wishlist", { title: "PETG", manufacturerId, materialId });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.data.addedByName, "orderanna (Zuhause Sued)");
    assert.equal((await remote("post", "/wishlist", { title: "X", addedByUserId: member.id })).status, 403);
    assert.equal((await remote("patch", `/wishlist/${created.body.data.id}`, { addedByUserId: member.id })).status, 403);
  });

  it("laesst Gaeste fremde Wuensche weder aendern noch loeschen noch bepreisen", async () => {
    const foreign = await wish(member.id, "ordermember");
    const own = await wish(guestId, "orderanna (Zuhause Sued)");
    for (const body of [{ status: "ORDERED" }, { inOrder: true }, { unitPriceCents: 100 }, { delivery: "REFILL" }, { title: "Y" }]) {
      assert.equal((await remote("patch", `/wishlist/${foreign.id}`, body)).status, 403, JSON.stringify(body));
    }
    assert.equal((await remote("delete", `/wishlist/${foreign.id}`)).status, 403);
    assert.equal((await remote("patch", "/wishlist/bulk", { ids: [own.id, foreign.id], inOrder: true })).status, 403);
    assert.equal((await remote("put", `/wishlist/costs/${manufacturerId}`, { shippingCents: 500, discountCents: 0 })).status, 403);
    assert.equal((await remote("delete", "/wishlist/done")).status, 403);
    assert.equal((await remote("delete", "/wishlist/all")).status, 404);
    assert.equal((await remote("patch", "/wishlist/bulk", { ids: [own.id], inOrder: true })).status, 200);
    assert.equal((await remote("patch", `/wishlist/${own.id}`, { quantity: 3 })).status, 200);
  });

  it("erlaubt mit mitverwalten Status, Preis und Versand, aber keinen fremden Inhalt", async () => {
    await grant(app, admin, pairing, anna, { filamentOrder: true, filamentOrderManage: true });
    const foreign = await wish(member.id, "ordermember");
    assert.equal((await remote("patch", `/wishlist/${foreign.id}`, { status: "ORDERED", unitPriceCents: 1500, inOrder: true })).status, 200);
    assert.equal((await remote("put", `/wishlist/costs/${manufacturerId}`, { shippingCents: 500, discountCents: 0 })).status, 200);
    assert.equal((await remote("patch", `/wishlist/${foreign.id}`, { title: "gekapert" })).status, 403);
    assert.equal((await remote("delete", `/wishlist/${foreign.id}`)).status, 403);
  });

  it("behaelt Artikel von Gaesten beim Abschliessen und Leeren, bis sie uebernommen sind", async () => {
    const guestItem = await wish(guestId, "Gast", { inOrder: true, status: "ORDERED" });
    const ownItem = await wish(member.id, "ordermember", { inOrder: true, status: "ORDERED" });
    const done = await local("post", "/api/wishlist/complete-order", admin, { itemIds: [guestItem.id, ownItem.id] });
    assert.equal(done.body.data.deleted, 1);
    assert.equal((await local("delete", "/api/wishlist/all", admin)).body.data.deleted, 0);
    await prisma.wishlistItem.update({ where: { id: guestItem.id }, data: { status: "DONE" } });
    assert.equal((await local("delete", "/api/wishlist/done", admin)).body.data.deleted, 0);
    assert.equal((await local("delete", "/api/wishlist/all", admin, { includeGuests: true })).body.data.deleted, 1);
  });

  it("schlaegt Artikel von Gaesten nicht zum Anlegen im eigenen Bestand vor", async () => {
    await wish(guestId, "Gast", { inOrder: true });
    const preview = await local("get", "/api/wishlist/stock-preview", admin);
    assert.equal(preview.body.data.entries[0].fromGuest, true);
    assert.equal(preview.body.data.entries[0].suggestedInventoryId, null);
  });

  it("uebernimmt nur eigene Artikel ins eigene Lager, und jeden nur einmal", async () => {
    const own = await wish(guestId, "Gast", { inOrder: true, status: "ORDERED", unitPriceCents: 1800 });
    const foreign = await wish(member.id, "ordermember", { inOrder: true });
    const res = await group("/takeover", { inventoryId: ownInventory, itemIds: [own.id, foreign.id] });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.created, 2);
    assert.equal(res.body.data.stocked, 1);
    assert.equal(res.body.data.skipped.length, 1);
    const spools = await prisma.spool.findMany({ where: { inventoryId: ownInventory } });
    assert.deepEqual(spools.map((spool) => [spool.colorName, spool.purchasePriceCents, spool.openedAt]), [["Rot", 1800, null], ["Rot", 1800, null]]);
    assert.ok((await prisma.wishlistItem.findUniqueOrThrow({ where: { id: own.id } })).stockedAt);
    assert.equal((await prisma.wishlistItem.findUniqueOrThrow({ where: { id: foreign.id } })).stockedAt, null);
    const again = await group("/takeover", { inventoryId: ownInventory, itemIds: [own.id] });
    assert.equal(again.body.data.created, 0);
  });

  it("legt nichts in einem fremden Lager an und markiert dann auch nichts", async () => {
    const own = await wish(guestId, "Gast", { inOrder: true });
    const res = await group("/takeover", { inventoryId: foreignInventory, itemIds: [own.id] });
    assert.equal(res.status, 404);
    assert.equal((await prisma.wishlistItem.findUniqueOrThrow({ where: { id: own.id } })).stockedAt, null);
  });

  it("markiert nur ueber die Verbindung und nur Eigenes als uebernommen", async () => {
    const foreign = await wish(member.id, "ordermember", { inOrder: true });
    assert.equal((await local("post", "/api/wishlist/taken", member, { ids: [foreign.id] })).status, 404);
    const res = await remote("post", "/wishlist/taken", { ids: [foreign.id] });
    assert.deepEqual(res.body.data.ids, []);
  });

  it("schickt nur eigene Wuensche in die Sammelbestellung und entfernt sie hier erst danach", async () => {
    const own = await wish(anna.id, "orderanna");
    const foreign = await wish(member.id, "ordermember");
    assert.equal((await group("/wishes/preview", { itemIds: [foreign.id] })).status, 404);
    assert.equal((await group("/wishes", { entries: [{ itemId: foreign.id, manufacturerId, materialId }] })).status, 404);
    const preview = await group("/wishes/preview", { itemIds: [own.id] });
    assert.equal(preview.body.data.entries[0].remoteManufacturerId, manufacturerId);
    assert.equal(preview.body.data.entries[0].remoteMaterialId, materialId);
    const sent = await group("/wishes", { entries: [{ itemId: own.id, manufacturerId, materialId }] });
    assert.deepEqual(sent.body.data, { sent: 1, failed: [] });
    assert.equal(await prisma.wishlistItem.count({ where: { id: own.id } }), 0);
    assert.equal(await prisma.wishlistItem.count({ where: { addedByUserId: guestId } }), 1);
  });

  it("fasst SizzleBrothers-Wuensche je Person zusammen und laesst Status und Preis beim Gastgeber", async () => {
    const product = await prisma.sizzleProduct.upsert({
      where: { shopifyVariantId: "v1" },
      update: {},
      create: { shopifyVariantId: "v1", shopifyProductId: "p1", handle: "sosse", title: "Sosse", priceCents: 500, syncedAt: new Date() }
    });
    await local("post", "/api/sizzle/wishes", member, { productId: product.id, quantity: 1 });
    const first = await remote("post", "/sizzle/wishes", { productId: product.id, quantity: 1 });
    await remote("post", "/sizzle/wishes", { productId: product.id, quantity: 2 });
    assert.equal(await prisma.sizzleWish.count(), 2);
    assert.equal((await prisma.sizzleWish.findUniqueOrThrow({ where: { id: first.body.data.id } })).quantity, 3);
    for (const body of [{ status: "ORDERED" }, { inOrder: true }]) {
      assert.equal((await remote("patch", `/sizzle/wishes/${first.body.data.id}`, body)).status, 403, JSON.stringify(body));
    }
    const foreign = await prisma.sizzleWish.findFirstOrThrow({ where: { addedByUserId: member.id } });
    assert.equal((await remote("patch", `/sizzle/wishes/${foreign.id}`, { quantity: 9 })).status, 403);
    assert.equal((await remote("delete", `/sizzle/wishes/${foreign.id}`)).status, 403);
    assert.equal((await remote("put", "/sizzle/costs", { shippingCents: 1, discountCents: 0 })).status, 404);
    assert.equal((await remote("delete", `/sizzle/wishes/${first.body.data.id}`)).status, 200);
  });

  it("schickt eigene SizzleBrothers-Wuensche ueber die Produktnummer des Shops", async () => {
    const product = await prisma.sizzleProduct.findFirstOrThrow();
    const own = await prisma.sizzleWish.create({ data: { productId: product.id, quantity: 2, addedByUserId: anna.id, addedByName: "orderanna" } });
    const res = await group("/sizzle", { wishIds: [own.id] });
    assert.deepEqual(res.body.data, { sent: 1, failed: [] });
    assert.equal(await prisma.sizzleWish.count({ where: { id: own.id } }), 0);
    assert.equal(await prisma.sizzleWish.count({ where: { addedByUserId: guestId, quantity: 2 } }), 1);
  });
});
