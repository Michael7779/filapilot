import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { cleanRemoteData, forwardTimeoutMs } from "../../src/services/peerProxy.js";
import { createInventoryWithMembers, createLoggedInUser, createSpoolIn, resetInventoryData, type TestUser } from "../helpers/fixtures.js";
import { allowUsers, close, grant, listen, pair, resetPeerData, type Pairing } from "../helpers/peerSetup.js";

// PNG-Signatur plus etwas Inhalt - mehr prueft der Server nicht.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 7)]);

describe("Fremdes Lager ueber die eigene Installation", () => {
  const app = createApp();
  let server: Server;
  let url = "";
  let admin: TestUser;
  let anna: TestUser;
  let pairing: Pairing;
  let inventoryId = "";
  let spoolId = "";

  const remote = (path: string) => `/api/remote/${pairing.clientId}${path}`;
  const get = (path: string) => request(app).get(remote(path)).set("Cookie", anna.cookie);

  before(async () => {
    await resetPeerData();
    await resetInventoryData();
    ({ server, url } = await listen(app));
    admin = await createLoggedInUser(app, "proxyadmin", "ADMIN");
    anna = await createLoggedInUser(app, "proxyanna");
    inventoryId = (await createInventoryWithMembers("Werkstatt", [{ userId: admin.id, role: "OWNER" }])).id;
    spoolId = (await createSpoolIn(inventoryId, "Rot")).id;
    pairing = await pair(app, admin, url);
    await allowUsers(app, admin, pairing, [anna]);
    await grant(app, admin, pairing, anna, { inventories: [{ inventoryId, role: "EDITOR" }] });
  });

  after(async () => {
    await close(server);
    await resetPeerData();
    await resetInventoryData();
  });

  it("nennt die Verbindung mit Freigaben und Lagern", async () => {
    const res = await request(app).get("/api/remote").set("Cookie", anna.cookie);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 1);
    const [source] = res.body.data;
    assert.equal(source.name, "Werkstatt Nord");
    assert.equal(source.available, true);
    assert.deepEqual(source.inventories.map((entry: { name: string; role: string }) => [entry.name, entry.role]), [["Werkstatt", "EDITOR"]]);
    assert.equal(source.me.printers, false);
  });

  it("legt an, aendert und wiegt Spulen beim Gastgeber", async () => {
    const existing = await prisma.spool.findUniqueOrThrow({ where: { id: spoolId } });
    const created = await request(app)
      .post(remote("/spools"))
      .set("Cookie", anna.cookie)
      .send({
        inventoryId,
        materialId: existing.materialId,
        manufacturerId: existing.manufacturerId,
        colorName: "Weiss",
        colorHex: "#ffffff",
        initialWeightG: 1000,
        remainingWeightG: 1000,
        purchasePriceCents: null,
        purchasedAt: null,
        location: null
      });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(await prisma.spool.count({ where: { inventoryId } }), 2);
    const weighed = await request(app).post(remote(`/spools/${spoolId}/weigh`)).set("Cookie", anna.cookie).send({ measuredWeightG: 600 });
    assert.equal(weighed.status, 400, "ohne Leergewicht sagt der Gastgeber, was fehlt");
    assert.match(weighed.body.error.message, /Leergewicht/);
  });

  it("reicht Fotos in beide Richtungen weiter und zeigt auf den eigenen Pfad", async () => {
    const upload = await request(app).put(remote(`/spools/${spoolId}/photo`)).set("Cookie", anna.cookie).set("Content-Type", "image/png").send(PNG);
    assert.equal(upload.status, 200, JSON.stringify(upload.body));
    assert.ok(upload.body.data.photoUrl.startsWith(remote(`/spools/${spoolId}/photo?v=`)), upload.body.data.photoUrl);
    const list = await get(`/spools?inventoryId=${inventoryId}`);
    const spool = list.body.data.find((entry: { id: string }) => entry.id === spoolId);
    assert.equal(spool.photoUrl, upload.body.data.photoUrl);
    const photo = await request(app).get(spool.photoUrl).set("Cookie", anna.cookie);
    assert.equal(photo.status, 200);
    assert.equal(photo.headers["content-type"], "image/png");
    assert.deepEqual(photo.body, PNG);
  });

  it("reicht Downloads als Anhang weiter", async () => {
    const csv = await get(`/spools/export?inventoryId=${inventoryId}&format=csv`);
    assert.equal(csv.status, 200);
    assert.match(csv.headers["content-type"] ?? "", /^text\/csv/);
    assert.match(csv.headers["content-disposition"] ?? "", /^attachment; filename="filapilot-spulen-[0-9-]+\.csv"$/);
    assert.match(csv.text, /Rot/);
    const json = await get(`/spools/export?inventoryId=${inventoryId}&format=json`);
    assert.equal(json.status, 200);
    assert.match(json.headers["content-disposition"] ?? "", /^attachment/);
    assert.ok(json.text.includes("Rot"));
  });

  it("meldet einen nicht erreichbaren Gastgeber, ohne abzumelden", async () => {
    await prisma.peerConnection.update({ where: { id: pairing.clientId }, data: { baseUrl: "http://127.0.0.1:9" } });
    const res = await get(`/spools?inventoryId=${inventoryId}`);
    assert.equal(res.status, 502);
    assert.equal(res.body.error.code, "UPSTREAM_ERROR");
    const sources = await request(app).get("/api/remote").set("Cookie", anna.cookie);
    assert.equal(sources.body.data[0].available, false);
    await prisma.peerConnection.update({ where: { id: pairing.clientId }, data: { baseUrl: url } });
  });

  it("wartet beim Kamerabild laenger als der Gastgeber auf seinen Drucker", () => {
    // Der Gastgeber gibt einen stummen Drucker nach 15 s auf; erst dann kommt seine eigentliche Meldung
    assert.ok((forwardTimeoutMs("/printers/11111111-1111-4111-8111-111111111111/camera/frame") ?? 0) > 20_000);
    assert.equal(forwardTimeoutMs("/spools"), undefined);
  });

  it("entschaerft Adressfelder der Gegenstelle", () => {
    const cleaned = cleanRemoteData(
      {
        items: [
          { photoUrl: "https://tracker.example/x.png", shopUrl: ["javascript", "alert(1)"].join(":"), imageUrl: "http://10.0.0.1/x" },
          { photoUrl: `/api/spools/${spoolId}/photo?v=5`, shopUrl: "https://shop.example/p", imageUrl: null },
          { photoUrl: "/api/settings/backups/x/download" }
        ]
      },
      "c1"
    );
    assert.deepEqual(cleaned, {
      items: [
        { photoUrl: null, shopUrl: null, imageUrl: null },
        { photoUrl: `/api/remote/c1/spools/${spoolId}/photo?v=5`, shopUrl: "https://shop.example/p", imageUrl: null },
        { photoUrl: null }
      ]
    });
  });
});
