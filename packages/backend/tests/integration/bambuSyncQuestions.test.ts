import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { BambuSpool } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import { setBambuCloudClientForTests, type BambuCloudClient } from "../../src/services/bambuCloudClient.js";
import { getConnectionInfo, saveConnection } from "../../src/services/bambuConnectionService.js";
import { runCloudSync } from "../../src/services/bambuSyncRunner.js";
import { syncInventoryFromCloud } from "../../src/services/bambuSyncService.js";
import { disconnectAllPrinters } from "../../src/services/printerRuntime.js";
import { createCatalogEntries, createInventoryWithMembers, resetInventoryData } from "../helpers/fixtures.js";

// Rueckfrage beim Abgleich mit der Bambu-Cloud: eine neue Cloud-Spule, zu der im Bestand eine ungeoeffnete Spule passen koennte,
// wird nicht still angelegt oder verknuepft, sondern als Frage geliefert; erst die Antwort legt an oder verknuepft.
describe("Bambu-Cloud-Abgleich: Rueckfrage bei neuen Spulen", () => {
  const actor = { id: null, username: "system" };
  let inventoryId = "";
  let inventoryName = "";
  let cloudSpools: BambuSpool[] = [];
  let unopenedId = "";

  const client: BambuCloudClient = {
    login: () => Promise.reject(new Error("nicht erwartet")),
    sendCode: () => Promise.resolve(),
    loginWithCode: () => Promise.reject(new Error("nicht erwartet")),
    getUserId: () => Promise.resolve("1"),
    listTasks: () => Promise.resolve([]),
    listFilaments: () => Promise.resolve(cloudSpools)
  };

  function black(over: Partial<BambuSpool> = {}): BambuSpool {
    return {
      id: "cloud-black",
      filamentVendor: "Test Hersteller",
      filamentType: "PLA",
      filamentName: "Test PLA",
      color: "#000000FF",
      netWeight: 800,
      totalNetWeight: 1000,
      status: 0,
      inPrinter: false,
      deviceName: null,
      ...over
    };
  }

  const inv = () => ({ id: inventoryId, name: inventoryName });

  before(async () => {
    await resetInventoryData();
  });

  beforeEach(async () => {
    setBambuCloudClientForTests(client);
    await prisma.bambuConnection.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.inventory.deleteMany();
    const inventory = await createInventoryWithMembers("Frage-Lager", []);
    inventoryId = inventory.id;
    inventoryName = inventory.name;
    const { materialId, manufacturerId } = await createCatalogEntries();
    unopenedId = (
      await prisma.spool.create({
        data: { materialId, manufacturerId, inventoryId, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 1000 }
      })
    ).id;
    cloudSpools = [black()];
  });

  after(async () => {
    disconnectAllPrinters();
    setBambuCloudClientForTests(null);
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("fragt nach, statt eine neue Spule anzulegen oder still zu verknuepfen - auch bei genau einem Treffer", async () => {
    const summary = await syncInventoryFromCloud(inventoryId, [black()], actor, inv());
    assert.deepEqual([summary.created, summary.linked, summary.pending.length], [0, 0, 1]);
    const [question] = summary.pending;
    assert.equal(question?.cloudId, "cloud-black");
    assert.deepEqual(question?.candidates.map((entry) => [entry.spoolId, entry.closeColor]), [[unopenedId, true]]);
    assert.equal(await prisma.spool.count({ where: { inventoryId } }), 1);
    assert.equal((await prisma.spool.findUniqueOrThrow({ where: { id: unopenedId } })).bambuCloudId, null);
  });

  it("verknuepft auf Antwort: Spule gilt als geoeffnet, bekommt Cloud-ID und das Restgewicht der Cloud", async () => {
    const summary = await syncInventoryFromCloud(inventoryId, [black()], actor, inv(), { "cloud-black": unopenedId });
    assert.deepEqual([summary.created, summary.linked, summary.pending.length], [0, 1, 0]);
    const linked = await prisma.spool.findUniqueOrThrow({ where: { id: unopenedId } });
    assert.deepEqual([linked.bambuCloudId, linked.remainingWeightG, linked.openedAt !== null], ["cloud-black", 800, true]);
    assert.equal(await prisma.spool.count({ where: { inventoryId } }), 1);
  });

  it("legt auf die Antwort 'neu anlegen' (null) eine neue Spule an und laesst die ungeoeffnete unberuehrt", async () => {
    const summary = await syncInventoryFromCloud(inventoryId, [black()], actor, inv(), { "cloud-black": null });
    assert.deepEqual([summary.created, summary.linked, summary.pending.length], [1, 0, 0]);
    assert.equal(await prisma.spool.count({ where: { inventoryId } }), 2);
    const untouched = await prisma.spool.findUniqueOrThrow({ where: { id: unopenedId } });
    assert.deepEqual([untouched.bambuCloudId, untouched.openedAt], [null, null]);
  });

  it("legt ohne passende ungeoeffnete Spule gleich an (nichts zu fragen) - auch bei anderer Farbe oder geoeffneter Spule", async () => {
    await prisma.spool.update({ where: { id: unopenedId }, data: { colorHex: "#FFFFFF" } });
    assert.deepEqual((await syncInventoryFromCloud(inventoryId, [black()], actor, inv())).pending, []);
    assert.equal(await prisma.spool.count({ where: { inventoryId, bambuCloudId: "cloud-black" } }), 1);

    await prisma.spool.deleteMany({ where: { bambuCloudId: "cloud-black" } });
    await prisma.spool.update({ where: { id: unopenedId }, data: { colorHex: "#000000", openedAt: new Date() } });
    assert.deepEqual((await syncInventoryFromCloud(inventoryId, [black()], actor, inv())).pending, []);
    assert.equal(await prisma.spool.count({ where: { inventoryId, bambuCloudId: "cloud-black" } }), 1);
  });

  it("ignoriert Antworten zu Cloud-IDs, die es nicht gibt oder die schon als Spule bestehen", async () => {
    const summary = await syncInventoryFromCloud(inventoryId, [black()], actor, inv(), { "gibt-es-nicht": unopenedId });
    assert.equal(summary.pending.length, 1);
    assert.equal((await prisma.spool.findUniqueOrThrow({ where: { id: unopenedId } })).bambuCloudId, null);
  });

  it("merkt die Zahl wartender Spulen an der Verbindung (Dashboard) und loescht sie nach der Antwort", async () => {
    await saveConnection({ inventoryId, region: "global", token: "TOKEN-Y", connectedByName: "owner" });
    const auto = await runCloudSync(inventoryId, actor, true);
    assert.equal(auto.pending.length, 1);
    assert.equal((await getConnectionInfo(inventoryId)).pendingSpools, 1);
    assert.equal(await prisma.spool.count({ where: { inventoryId } }), 1, "der automatische Abgleich legt nichts an");

    await runCloudSync(inventoryId, actor, false, { "cloud-black": unopenedId });
    assert.equal((await getConnectionInfo(inventoryId)).pendingSpools, 0);
  });
});
