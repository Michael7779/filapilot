import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { setBambuCloudClientForTests, type BambuCloudClient } from "../../src/services/bambuCloudClient.js";
import { saveConnection } from "../../src/services/bambuConnectionService.js";
import { createCatalogEntries, createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

const CLOUD_ID = "cloud-black";

// Negativ-Tests zur Rueckfrage beim Abgleich: wer darf antworten, und welche Spule darf als Ziel angegeben werden.
describe("Bambu-Abgleich: Antworten auf Rueckfragen (Negativ-Tests)", () => {
  const app = createApp();
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let lagerA = "";
  let lagerB = "";
  let mine = "";
  let foreign = "";

  const client: BambuCloudClient = {
    login: () => Promise.reject(new Error("nicht erwartet")),
    sendCode: () => Promise.resolve(),
    loginWithCode: () => Promise.reject(new Error("nicht erwartet")),
    getUserId: () => Promise.resolve("1"),
    listTasks: () => Promise.resolve([]),
    listFilaments: () =>
      Promise.resolve([
        { id: CLOUD_ID, filamentVendor: "Test Hersteller", filamentType: "PLA", filamentName: "Test PLA", color: "#000000FF", netWeight: 800, totalNetWeight: 1000, status: 0 }
      ])
  };

  const url = (lager: string) => "/api/inventories/" + lager + "/bambu-import/sync";
  const answer = (lager: string, user: TestUser | null, body: unknown) => {
    const req = request(app).post(url(lager));
    return (user ? req.set("Cookie", user.cookie) : req).send(body as object);
  };

  async function unopened(inventoryId: string): Promise<string> {
    const { materialId, manufacturerId } = await createCatalogEntries();
    return (
      await prisma.spool.create({
        data: { materialId, manufacturerId, inventoryId, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 1000 }
      })
    ).id;
  }

  before(async () => {
    await resetInventoryData();
    const owner = await createLoggedInUser(app, "sqowner");
    editor = await createLoggedInUser(app, "sqeditor");
    viewer = await createLoggedInUser(app, "sqviewer");
    outsider = await createLoggedInUser(app, "sqoutsider");
    lagerA = (
      await createInventoryWithMembers("Antwort A", [
        { userId: owner.id, role: "OWNER" },
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    lagerB = (await createInventoryWithMembers("Antwort B", [{ userId: outsider.id, role: "OWNER" }])).id;
  });

  beforeEach(async () => {
    setBambuCloudClientForTests(client);
    await prisma.bambuConnection.deleteMany();
    await prisma.spool.deleteMany();
    await saveConnection({ inventoryId: lagerA, region: "global", token: "TOKEN-A", connectedByName: "sqowner" });
    mine = await unopened(lagerA);
    foreign = await unopened(lagerB);
  });

  after(async () => {
    setBambuCloudClientForTests(null);
    await prisma.spool.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("ohne Antwort wird nichts angelegt: der Abgleich meldet die Frage und merkt sie an der Verbindung", async () => {
    const res = await answer(lagerA, editor, {});
    assert.equal(res.status, 200);
    assert.equal(res.body.data.pending.length, 1);
    assert.equal(await prisma.spool.count({ where: { inventoryId: lagerA } }), 1);
    const info = await request(app).get("/api/inventories/" + lagerA + "/bambu-import/connection").set("Cookie", viewer.cookie);
    assert.equal(info.body.data.pendingSpools, 1);
  });

  it("Betrachter, Fremde und Anonyme koennen nicht antworten - nichts wird verknuepft", async () => {
    const body = { decisions: { [CLOUD_ID]: mine } };
    assert.equal((await answer(lagerA, viewer, body)).status, 403);
    assert.equal((await answer(lagerA, outsider, body)).status, 404);
    assert.equal((await answer(lagerA, null, body)).status, 401);
    const spool = await prisma.spool.findUniqueOrThrow({ where: { id: mine } });
    assert.deepEqual([spool.bambuCloudId, spool.openedAt], [null, null]);
    assert.equal(await prisma.spool.count({ where: { inventoryId: lagerA } }), 1);
  });

  it("eine Spule aus einem anderen Lager als Ziel wird nie verknuepft: es wird nichts angelegt, die fremde bleibt unveraendert", async () => {
    const res = await answer(lagerA, editor, { decisions: { [CLOUD_ID]: foreign } });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.data.created, res.body.data.linked, res.body.data.pending.length], [0, 0, 1]);
    const other = await prisma.spool.findUniqueOrThrow({ where: { id: foreign } });
    assert.deepEqual([other.bambuCloudId, other.openedAt, other.remainingWeightG, other.inventoryId], [null, null, 1000, lagerB]);
    assert.equal(await prisma.spool.count({ where: { inventoryId: lagerB } }), 1);
  });

  it("eine schon geoeffnete oder schon verknuepfte Spule als Ziel wird nicht ueberschrieben", async () => {
    await prisma.spool.update({ where: { id: mine }, data: { openedAt: new Date(), bambuCloudId: "andere-cloud-id", remainingWeightG: 300 } });
    const res = await answer(lagerA, editor, { decisions: { [CLOUD_ID]: mine } });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.data.created, res.body.data.linked], [0, 0]);
    const spool = await prisma.spool.findUniqueOrThrow({ where: { id: mine } });
    assert.deepEqual([spool.bambuCloudId, spool.remainingWeightG], ["andere-cloud-id", 300]);
  });

  it("lehnt einen ungueltigen Body ab (400): keine UUID, falsche Form, zu viele Eintraege", async () => {
    assert.equal((await answer(lagerA, editor, { decisions: { [CLOUD_ID]: "kein-uuid" } })).status, 400);
    assert.equal((await answer(lagerA, editor, { decisions: [mine] })).status, 400);
    const tooMany = Object.fromEntries(Array.from({ length: 201 }, (_, index) => ["id" + index, mine]));
    assert.equal((await answer(lagerA, editor, { decisions: tooMany })).status, 400);
    assert.equal(await prisma.spool.count({ where: { inventoryId: lagerA } }), 1);
  });

  it("der Bearbeiter kann mit der eigenen ungeoeffneten Spule verknuepfen", async () => {
    const res = await answer(lagerA, editor, { decisions: { [CLOUD_ID]: mine } });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.data.created, res.body.data.linked, res.body.data.pending.length], [0, 1, 0]);
    assert.equal((await prisma.spool.findUniqueOrThrow({ where: { id: mine } })).bambuCloudId, CLOUD_ID);
  });

  it("eine archivierte Spule aus einem anderen Lager wird nie zurueckgeholt: es wird nichts angelegt, die fremde bleibt archiviert", async () => {
    const { materialId, manufacturerId } = await createCatalogEntries();
    const archivedForeign = await prisma.spool.create({
      data: {
        materialId,
        manufacturerId,
        inventoryId: lagerB,
        colorName: "Schwarz",
        colorHex: "#000000",
        initialWeightG: 1000,
        remainingWeightG: 300,
        openedAt: new Date(),
        bambuCloudId: "cloud-old",
        archivedAt: new Date(),
        archiveReason: "CLOUD_REMOVED"
      }
    });
    const res = await answer(lagerA, editor, { decisions: { [CLOUD_ID]: archivedForeign.id } });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.data.created, res.body.data.restored, res.body.data.pending.length], [0, 0, 1]);
    const other = await prisma.spool.findUniqueOrThrow({ where: { id: archivedForeign.id } });
    assert.deepEqual([other.bambuCloudId, other.remainingWeightG, other.archivedAt !== null, other.inventoryId], ["cloud-old", 300, true, lagerB]);
  });

  it("Betrachter und Fremde koennen keine archivierte Spule zurueckholen", async () => {
    const { materialId, manufacturerId } = await createCatalogEntries();
    const archivedMine = await prisma.spool.create({
      data: { materialId, manufacturerId, inventoryId: lagerA, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 300, openedAt: new Date(), bambuCloudId: "cloud-old", archivedAt: new Date(), archiveReason: "CLOUD_REMOVED" }
    });
    const body = { decisions: { [CLOUD_ID]: archivedMine.id } };
    assert.equal((await answer(lagerA, viewer, body)).status, 403);
    assert.equal((await answer(lagerA, outsider, body)).status, 404);
    assert.equal((await answer(lagerA, null, body)).status, 401);
    const spool = await prisma.spool.findUniqueOrThrow({ where: { id: archivedMine.id } });
    assert.deepEqual([spool.bambuCloudId, spool.archivedAt !== null], ["cloud-old", true]);
  });

  it("der Bearbeiter kann die eigene archivierte Spule zurueckholen", async () => {
    const { materialId, manufacturerId } = await createCatalogEntries();
    const archivedMine = await prisma.spool.create({
      data: { materialId, manufacturerId, inventoryId: lagerA, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 300, openedAt: new Date(), bambuCloudId: "cloud-old", archivedAt: new Date(), archiveReason: "CLOUD_REMOVED" }
    });
    const res = await answer(lagerA, editor, { decisions: { [CLOUD_ID]: archivedMine.id } });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.data.created, res.body.data.restored], [0, 1]);
    const spool = await prisma.spool.findUniqueOrThrow({ where: { id: archivedMine.id } });
    assert.deepEqual([spool.bambuCloudId, spool.archivedAt, spool.remainingWeightG], [CLOUD_ID, null, 800]);
  });
});
