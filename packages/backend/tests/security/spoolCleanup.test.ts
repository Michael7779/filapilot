import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { syncInventoryFromCloud } from "../../src/services/bambuSyncService.js";
import { readPhoto, savePhoto } from "../../src/services/spoolPhotoService.js";
import {
  createCatalogEntries,
  createInventoryWithMembers,
  createLoggedInUser,
  createPrinterIn,
  resetInventoryData,
  type TestUser
} from "../helpers/fixtures.js";

// "Bestand aufraeumen": eine Cloud-Spule wird mit der ungeoeffneten Spule zusammengefuehrt, die sie in Wahrheit ist.
describe("Bestand aufraeumen (Cloud-Spule mit ungeoeffneter Spule zusammenfuehren)", () => {
  const app = createApp();
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let lagerA = "";
  let lagerB = "";
  let materialId = "";
  let manufacturerId = "";
  let cloudId = "";
  let targetId = "";

  async function spool(inventoryId: string, over: Record<string, unknown> = {}): Promise<string> {
    const data = { materialId, manufacturerId, inventoryId, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 1000, ...over };
    return (await prisma.spool.create({ data, select: { id: true } })).id;
  }
  const cloudSpool = (inventoryId: string, over: Record<string, unknown> = {}): Promise<string> =>
    spool(inventoryId, { bambuCloudId: "cloud-1", openedAt: new Date("2026-11-30T10:00:00Z"), remainingWeightG: 700, note: "Aus Bambu", ...over });

  const url = (lager: string) => "/api/inventories/" + lager + "/cleanup";
  const get = (user: TestUser | null, lager = lagerA) => {
    const req = request(app).get(url(lager));
    return user ? req.set("Cookie", user.cookie) : req;
  };
  const post = (user: TestUser | null, body: unknown, lager = lagerA) => {
    const req = request(app).post(url(lager));
    return (user ? req.set("Cookie", user.cookie) : req).send(body as object);
  };
  const pair = (cloud = cloudId, target = targetId) => ({ merges: [{ cloudSpoolId: cloud, targetSpoolId: target }] });
  const snapshot = async () => JSON.stringify(await prisma.spool.findMany({ orderBy: { id: "asc" } }));

  before(async () => {
    await resetInventoryData();
    editor = await createLoggedInUser(app, "cleaneditor");
    viewer = await createLoggedInUser(app, "cleanviewer");
    outsider = await createLoggedInUser(app, "cleanoutsider");
    lagerA = (
      await createInventoryWithMembers("Aufraeum A", [
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    lagerB = (await createInventoryWithMembers("Aufraeum B", [{ userId: outsider.id, role: "OWNER" }])).id;
    ({ materialId, manufacturerId } = await createCatalogEntries());
  });

  beforeEach(async () => {
    await prisma.printJob.deleteMany();
    await prisma.printer.deleteMany();
    await prisma.spool.deleteMany();
    cloudId = await cloudSpool(lagerA);
    targetId = await spool(lagerA, { purchasePriceCents: 2000, purchasedAt: new Date("2026-11-01"), location: "Regal A" });
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("zeigt nur passende Paare des eigenen Lagers: gleiches Material, aehnliche Farbe, unbenutzt", async () => {
    await spool(lagerA, { colorName: "Weiss", colorHex: "#FFFFFF" });
    await spool(lagerA, { openedAt: new Date(), remainingWeightG: 500 });
    await spool(lagerB);
    await cloudSpool(lagerA, { bambuCloudId: "cloud-blau", colorName: "Blau", colorHex: "#0000FF" });
    const res = await get(editor);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.rows.length, 1);
    const [row] = res.body.data.rows;
    assert.equal(row.cloud.spoolId, cloudId);
    assert.deepEqual(row.candidates.map((entry: { spoolId: string; closeColor: boolean }) => [entry.spoolId, entry.closeColor]), [[targetId, true]]);
    assert.deepEqual([row.candidates[0].purchasePriceCents, row.candidates[0].location], [2000, "Regal A"]);
  });

  it("fuehrt zusammen: eigene Angaben bleiben, Cloud liefert Verbindung und Gewicht, Verlauf und AMS-Fach ziehen um", async () => {
    const printer = await createPrinterIn(lagerA);
    await prisma.printJob.create({ data: { printerId: printer.id, spoolId: cloudId, name: "Teil", filamentUsedG: 100, startedAt: new Date() } });
    await prisma.spoolWeightLog.create({ data: { spoolId: cloudId, inventoryId: lagerA, deltaG: 300, remainingG: 700, source: "CLOUD_SYNC" } });
    await prisma.amsSlotAssignment.create({ data: { printerId: printer.id, slotIndex: 0, spoolId: cloudId } });

    const res = await post(editor, pair());
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { merged: 1 });
    assert.equal(await prisma.spool.findUnique({ where: { id: cloudId } }), null);
    const merged = await prisma.spool.findUniqueOrThrow({ where: { id: targetId } });
    assert.deepEqual(
      [merged.bambuCloudId, merged.remainingWeightG, merged.openedAt?.toISOString(), merged.purchasePriceCents, merged.location, merged.note],
      ["cloud-1", 700, "2026-11-30T10:00:00.000Z", 2000, "Regal A", "Aus Bambu"]
    );
    const job = await prisma.printJob.findFirstOrThrow();
    assert.deepEqual([job.spoolId, job.costCents], [targetId, 200]);
    assert.equal((await prisma.spoolWeightLog.findFirstOrThrow({ where: { deltaG: 300 } })).spoolId, targetId);
    assert.equal(await prisma.spoolWeightLog.count(), 1, "kein zusaetzlicher Verbrauch durch das Zusammenfuehren");
    assert.equal((await prisma.amsSlotAssignment.findFirstOrThrow()).spoolId, targetId);
    assert.equal(await prisma.auditLog.count({ where: { entityId: { in: [cloudId, targetId] } } }), 2);
  });

  it("legt der naechste Abgleich die zusammengefuehrte Cloud-Spule nicht wieder an", async () => {
    assert.equal((await post(editor, pair())).status, 200);
    const summary = await syncInventoryFromCloud(
      lagerA,
      [{ id: "cloud-1", filamentVendor: "Test Hersteller", filamentType: "PLA", filamentName: "Test PLA", color: "#000000FF", netWeight: 650, totalNetWeight: 1000, status: 0 }],
      { id: null, username: "system" },
      { id: lagerA, name: "Aufraeum A" }
    );
    assert.deepEqual([summary.created, summary.updated, summary.pending.length], [0, 1, 0]);
    assert.equal(await prisma.spool.count({ where: { inventoryId: lagerA } }), 1);
  });

  it("nimmt ein Foto der Cloud-Spule mit, wenn die eigene keines hat", async () => {
    await savePhoto(cloudId, Buffer.from("foto"));
    await prisma.spool.update({ where: { id: cloudId }, data: { photoUrl: `/api/spools/${cloudId}/photo?v=1` } });
    assert.equal((await post(editor, pair())).status, 200);
    assert.equal((await readPhoto(targetId))?.toString(), "foto");
    assert.equal(await readPhoto(cloudId), null);
    assert.ok((await prisma.spool.findUniqueOrThrow({ where: { id: targetId } })).photoUrl?.includes(targetId));
  });

  it("Anonyme, Fremde und Betrachter koennen weder ansehen noch zusammenfuehren", async () => {
    const before = await snapshot();
    for (const [user, status] of [[null, 401], [outsider, 404], [viewer, 403]] as const) {
      assert.equal((await get(user)).status, status);
      assert.equal((await post(user, pair())).status, status);
    }
    assert.equal(await snapshot(), before);
  });

  it("lehnt fremde, geoeffnete, archivierte und unpassende Spulen ab (409), ohne etwas zu aendern", async () => {
    const other = await prisma.material.create({ data: { name: "Test PETG Aufraeumen", manufacturerId, printTempMinC: 220, printTempMaxC: 250 } });
    const bad = [
      pair(cloudId, await spool(lagerB)),
      pair(await cloudSpool(lagerB, { bambuCloudId: "fremd" }), targetId),
      pair(cloudId, await spool(lagerA, { openedAt: new Date(), remainingWeightG: 500 })),
      pair(cloudId, await spool(lagerA, { archivedAt: new Date() })),
      pair(cloudId, await spool(lagerA, { materialId: other.id })),
      pair(cloudId, await cloudSpool(lagerA, { bambuCloudId: "zweite" })),
      pair(await spool(lagerA), targetId)
    ];
    const before = await snapshot();
    for (const body of bad) {
      assert.equal((await post(editor, body)).status, 409, JSON.stringify(body));
    }
    assert.equal(await snapshot(), before);
    await prisma.spool.deleteMany({ where: { materialId: other.id } });
    await prisma.material.delete({ where: { id: other.id } });
  });

  it("fuehrt alles oder nichts zusammen und lehnt doppelte Angaben und ungueltige Eingaben ab (400)", async () => {
    const second = await cloudSpool(lagerA, { bambuCloudId: "cloud-2" });
    const free = await spool(lagerA);
    const opened = await spool(lagerA, { openedAt: new Date(), remainingWeightG: 500 });
    const before = await snapshot();
    const half = { merges: [{ cloudSpoolId: cloudId, targetSpoolId: targetId }, { cloudSpoolId: second, targetSpoolId: opened }] };
    assert.equal((await post(editor, half)).status, 409);
    const invalid = [
      { merges: [{ cloudSpoolId: cloudId, targetSpoolId: targetId }, { cloudSpoolId: second, targetSpoolId: targetId }] },
      { merges: [{ cloudSpoolId: cloudId, targetSpoolId: targetId }, { cloudSpoolId: cloudId, targetSpoolId: free }] },
      { merges: [{ cloudSpoolId: cloudId, targetSpoolId: cloudId }] },
      { merges: [] },
      { merges: [{ cloudSpoolId: "x", targetSpoolId: targetId }] },
      {}
    ];
    for (const body of invalid) {
      assert.equal((await post(editor, body)).status, 400, JSON.stringify(body));
    }
    assert.equal(await snapshot(), before);
  });
});
