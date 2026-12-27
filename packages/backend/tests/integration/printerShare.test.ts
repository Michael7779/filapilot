import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { AmsSlotStatus, BambuSpool, PrinterLiveStatus, PrintState } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import { autoAssignAmsSlots } from "../../src/services/amsAutoAssign.js";
import { syncInventoryFromCloud } from "../../src/services/bambuSyncService.js";
import { setBambuCloudClientForTests, type BambuCloudClient } from "../../src/services/bambuCloudClient.js";
import { saveConnection } from "../../src/services/bambuConnectionService.js";
import { recordPrintHistory } from "../../src/services/printHistory.js";
import { processPrinterStatus, resetPrintJobTrackerForTests } from "../../src/services/printJobTracker.js";
import { listPrintJobs } from "../../src/services/printJobService.js";
import { computeConsumption } from "../../src/services/statsService.js";
import { moveSelectedSpools } from "../../src/services/spoolMoveService.js";
import { stockFromWishlist } from "../../src/services/wishlistStockService.js";
import { createCatalogEntries, createInventoryWithMembers, createPrinterIn, resetInventoryData } from "../helpers/fixtures.js";

// Ein Drucker gehoert dem Lager "Micky" (dort haengt das Bambu-Konto) und ist mit dem Lager "Petra" geteilt.
const actor = { id: null, username: "system" };
const admin = { id: "test-admin", role: "ADMIN" as const, username: "admin" };

describe("Geteilter Drucker", () => {
  let micky = { id: "", name: "Micky" };
  let petra = { id: "", name: "Petra" };
  let printerId = "";
  let serial = "";
  let materialId = "";
  let manufacturerId = "";

  const share = () => prisma.printerShare.create({ data: { printerId, inventoryId: petra.id } });
  const spoolIn = async (inventoryId: string, over: Record<string, unknown> = {}): Promise<string> =>
    (
      await prisma.spool.create({
        data: { materialId, manufacturerId, inventoryId, colorName: "Rot", colorHex: "#FF0000", initialWeightG: 1000, remainingWeightG: 500, ...over }
      })
    ).id;
  const spool = (id: string) => prisma.spool.findUniqueOrThrow({ where: { id } });
  const slots = () => prisma.amsSlotAssignment.findMany({ where: { printerId }, orderBy: { slotIndex: "asc" } });
  const move = (spoolId: string) => moveSelectedSpools({ inventoryId: micky.id, targetInventoryId: petra.id, spoolIds: [spoolId] }, actor);

  const live = (slotIndex: number, remainingPercent = 50): AmsSlotStatus => ({ slotIndex, reportedMaterial: "PLA", reportedColorHex: "#FF0000", remainingPercent });
  const status = (printState: PrintState, amsSlots: AmsSlotStatus[]): PrinterLiveStatus => ({
    printerId,
    connected: true,
    printing: printState === "running",
    printState,
    currentJobName: "Testteil",
    progressPercent: null,
    remainingSeconds: null,
    amsSlots
  });

  const cloudSpool = (id: string, netWeight = 500, over: Partial<BambuSpool> = {}): BambuSpool => ({
    id,
    filamentVendor: "Test Hersteller",
    filamentType: "PLA",
    filamentName: "Test PLA",
    color: "FF0000",
    netWeight,
    totalNetWeight: 1000,
    status: 0,
    inPrinter: false,
    deviceName: null,
    ...over
  });
  const sync = (cloud: BambuSpool[], decisions: Record<string, string | null> = {}, options = {}) =>
    syncInventoryFromCloud(micky.id, cloud, actor, micky, decisions, options);

  before(async () => {
    await resetInventoryData();
  });

  beforeEach(async () => {
    await resetInventoryData();
    await prisma.bambuConnection.deleteMany();
    resetPrintJobTrackerForTests();
    micky = await createInventoryWithMembers("Micky", []);
    petra = await createInventoryWithMembers("Petra", []);
    ({ materialId, manufacturerId } = await createCatalogEntries());
    printerId = (await createPrinterIn(micky.id, "P1S")).id;
    serial = (await prisma.printer.findUniqueOrThrow({ where: { id: printerId } })).serialNumber;
  });

  after(async () => {
    setBambuCloudClientForTests(null);
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("behaelt das AMS-Fach beim Verschieben einer Spule in ein mitnutzendes Lager, sonst nicht", async () => {
    const id = await spoolIn(micky.id);
    await prisma.amsSlotAssignment.create({ data: { printerId, slotIndex: 0, spoolId: id } });
    await share();
    await move(id);
    assert.deepEqual((await slots()).map((slot) => slot.spoolId), [id]);

    await prisma.printerShare.deleteMany();
    await moveSelectedSpools({ inventoryId: petra.id, targetInventoryId: micky.id, spoolIds: [id] }, actor);
    await prisma.amsSlotAssignment.deleteMany();
    await prisma.amsSlotAssignment.create({ data: { printerId, slotIndex: 0, spoolId: id } });
    await move(id);
    assert.deepEqual(await slots(), []);
  });

  it("der Abgleich des Konto-Lagers fuehrt das Restgewicht verschobener Spulen nach, im Verlauf ihres Lagers", async () => {
    const id = await spoolIn(micky.id, { bambuCloudId: "c1", openedAt: new Date() });
    await move(id);

    const summary = await sync([cloudSpool("c1", 300)]);

    assert.equal(summary.created, 0);
    assert.equal(summary.updated, 1);
    assert.equal((await spool(id)).remainingWeightG, 300);
    assert.equal((await spool(id)).inventoryId, petra.id);
    const logs = await prisma.spoolWeightLog.findMany({ where: { spoolId: id } });
    assert.deepEqual(logs.map((log) => [log.inventoryId, log.deltaG]), [[petra.id, 200]]);
  });

  it("ordnet nach dem Abgleich die verschobene Spule dem Fach zu, wenn der Chip passt", async () => {
    await share();
    const id = await spoolIn(micky.id, { bambuCloudId: "c1" });
    await move(id);

    const result = await autoAssignAmsSlots(micky, [cloudSpool("c1", 500, { inPrinter: true, devId: serial, amsId: 0, slotId: 1 })], actor, {
      statusOf: () => status("idle", [live(1)])
    });

    assert.equal(result.assigned, 1);
    assert.deepEqual((await slots()).map((slot) => [slot.slotIndex, slot.spoolId]), [[1, id]]);
  });

  it("ohne Teilen wird eine verschobene Spule nicht ins AMS gelegt", async () => {
    const id = await spoolIn(micky.id, { bambuCloudId: "c1" });
    await move(id);
    const result = await autoAssignAmsSlots(micky, [cloudSpool("c1", 500, { inPrinter: true, devId: serial, amsId: 0, slotId: 1 })], actor, {
      statusOf: () => status("idle", [live(1)])
    });
    assert.equal(result.assigned, 0);
  });

  it("bucht einen Cloud-Druck auf die Spule im anderen Lager; nur dieses Lager sieht ihn", async () => {
    await share();
    await prisma.printer.update({ where: { id: printerId }, data: { connectionMode: "CLOUD" } });
    await saveConnection({ inventoryId: micky.id, region: "global", token: "TOKEN", connectedByName: "test" });
    const id = await spoolIn(petra.id, { bambuCloudId: "c1", bambuAccountInventoryId: micky.id, purchasePriceCents: 2000 });
    await prisma.amsSlotAssignment.create({ data: { printerId, slotIndex: 0, spoolId: id } });
    const task = {
      id: 1,
      status: 2,
      deviceId: serial,
      designTitle: "Testteil",
      startTime: new Date(Date.now() + 1000).toISOString(),
      endTime: new Date(Date.now() + 60_000).toISOString(),
      amsDetailMapping: [{ amsId: 0, slotId: 0, weight: 31, filamentType: "PLA", targetColor: "FF0000FF" }]
    };
    setBambuCloudClientForTests({ listTasks: () => Promise.resolve([task]) } as unknown as BambuCloudClient);

    assert.equal(await recordPrintHistory(micky.id, actor), 1);

    const query = { limit: 20 };
    const inPetra = await listPrintJobs(admin, { ...query, inventoryId: petra.id });
    assert.deepEqual(inPetra.jobs.map((job) => [job.spoolId, job.inventoryName]), [[id, "Petra"]]);
    assert.deepEqual((await listPrintJobs(admin, { ...query, inventoryId: petra.id, printerId })).jobs.length, 1);
    assert.deepEqual((await listPrintJobs(admin, { ...query, inventoryId: micky.id })).jobs, []);
    assert.equal((await listPrintJobs(admin, { ...query, inventoryId: "all" })).jobs.length, 1);
    const stats = await computeConsumption([petra.id], { period: "day", timeZone: "Europe/Berlin" }, new Date(Date.now() + 120_000));
    assert.deepEqual(stats.byPrinter, [{ label: "P1S", consumedG: 31 }]);
    const own = await computeConsumption([micky.id], { period: "day", timeZone: "Europe/Berlin" }, new Date(Date.now() + 120_000));
    assert.deepEqual(own.byPrinter, []);
  });

  it("zieht bei lokaler Verbindung den Verbrauch von der Spule im anderen Lager ab", async () => {
    await share();
    const id = await spoolIn(petra.id);
    await prisma.amsSlotAssignment.create({ data: { printerId, slotIndex: 0, spoolId: id } });
    const printer = { id: printerId, inventoryId: micky.id, connectionMode: "LOCAL" as const };

    await processPrinterStatus(printer, status("running", [live(0, 50)]));
    await processPrinterStatus(printer, status("finished", [live(0, 40)]));

    assert.equal((await spool(id)).remainingWeightG, 400);
    const jobs = await prisma.printJob.findMany();
    assert.deepEqual(jobs.map((job) => [job.spoolId, job.inventoryId, job.filamentUsedG]), [[id, petra.id, 100]]);
  });

  describe("neue Spulen aus der Cloud", () => {
    it("fragt bei einer aus der Wunschliste angelegten Spule im anderen Lager und verknuepft sie dort", async () => {
      await share();
      const wish = await prisma.wishlistItem.create({
        data: { title: "Rot", quantity: 1, delivery: "REFILL", inOrder: true, manufacturerId, materialId, colorName: "Rot", colorHex: "#FF0000", addedByName: "Petra" }
      });
      // Die Wunschliste merkt sich, wer angelegt hat - dafuer braucht es ein echtes Konto
      await prisma.user.create({ data: { id: admin.id, username: admin.username, email: "admin@example.test", passwordHash: "-", role: "ADMIN" } });
      await stockFromWishlist(admin, { entries: [{ itemId: wish.id, inventoryId: petra.id }], purchasedAt: null }, actor);
      const stocked = await prisma.spool.findFirstOrThrow({ where: { inventoryId: petra.id } });

      const asked = await sync([cloudSpool("new-1", 1000)]);

      assert.equal(asked.created, 0);
      assert.deepEqual(asked.pending[0]?.candidates.map((entry) => [entry.spoolId, entry.inventoryName]), [[stocked.id, "Petra"]]);
      assert.deepEqual(asked.pending[0]?.targets?.map((entry) => entry.name), ["Micky", "Petra"]);

      const answered = await sync([cloudSpool("new-1", 990)], { "new-1": stocked.id });

      assert.equal(answered.linked, 1);
      const linked = await spool(stocked.id);
      assert.deepEqual([linked.inventoryId, linked.bambuCloudId, linked.bambuAccountInventoryId, linked.remainingWeightG], [petra.id, "new-1", micky.id, 990]);

      const later = await sync([cloudSpool("new-1", 800)]);
      assert.deepEqual([later.pending.length, later.created, later.updated], [0, 0, 1]);
      assert.equal((await spool(stocked.id)).remainingWeightG, 800);
      assert.equal(await prisma.spool.count(), 1);
    });

    it("fragt auch ohne passende Spule, in welches Lager die neue gehoert", async () => {
      await share();
      const asked = await sync([cloudSpool("new-1")]);
      assert.deepEqual([asked.created, asked.pending.length, asked.pending[0]?.candidates.length], [0, 1, 0]);

      const answered = await sync([cloudSpool("new-1")], { "new-1": null }, { targets: { "new-1": petra.id } });

      assert.equal(answered.created, 1);
      const created = await prisma.spool.findFirstOrThrow();
      assert.deepEqual([created.inventoryId, created.bambuAccountInventoryId], [petra.id, micky.id]);
      assert.equal((await sync([cloudSpool("new-1", 400)])).updated, 1);
      assert.equal((await spool(created.id)).remainingWeightG, 400);
    });

    it("legt ohne Recht im anderen Lager dort nichts an und zeigt dessen Spulen nicht", async () => {
      await share();
      await spoolIn(petra.id, { remainingWeightG: 1000 });
      const options = { editableIds: [micky.id] };

      const asked = await sync([cloudSpool("new-1", 1000)], {}, options);
      assert.deepEqual(asked.pending[0]?.candidates, []);
      assert.deepEqual(asked.pending[0]?.targets?.map((entry) => entry.name), ["Micky"]);

      await assert.rejects(sync([cloudSpool("new-1", 1000)], { "new-1": null }, { ...options, targets: { "new-1": petra.id } }), /Lager wurde nicht gefunden/);
      assert.equal(await prisma.spool.count(), 1);
    });

    it("lehnt ein Lager, das den Drucker nicht mitnutzt, als Ziel ab", async () => {
      await share();
      const foreign = await createInventoryWithMembers("Fremd", []);
      await assert.rejects(sync([cloudSpool("new-1")], { "new-1": null }, { targets: { "new-1": foreign.id } }), /Lager wurde nicht gefunden/);
      assert.equal(await prisma.spool.count(), 0);
    });

    it("legt ohne geteilten Drucker wie bisher ohne Rueckfrage an", async () => {
      const summary = await sync([cloudSpool("new-1")]);
      assert.deepEqual([summary.created, summary.pending.length], [1, 0]);
    });
  });
});
