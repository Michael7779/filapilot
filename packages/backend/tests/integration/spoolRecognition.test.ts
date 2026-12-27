import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { BambuSpool } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import { syncInventoryFromCloud } from "../../src/services/bambuSyncService.js";
import { cleanupOverview, mergeSpools } from "../../src/services/spoolCleanupService.js";
import { createCatalogEntries, createInventoryWithMembers, createPrinterIn, resetInventoryData } from "../helpers/fixtures.js";

// Wege, auf denen frueher eine zweite Spule entstand, obwohl die richtige schon im Bestand lag.
describe("Spulen-Erkennung: keine zweite Spule", () => {
  const actor = { id: null, username: "system" };
  let inventory = { id: "", name: "" };
  let materialId = "";
  let manufacturerId = "";

  const cloud = (over: Partial<BambuSpool> = {}): BambuSpool => ({
    id: "cloud-1",
    filamentVendor: "Test Hersteller",
    filamentType: "PLA",
    filamentName: "Test PLA",
    color: "#000000FF",
    netWeight: 1000,
    totalNetWeight: 1000,
    status: 0,
    inPrinter: false,
    deviceName: null,
    ...over
  });

  const stock = async (over: Record<string, unknown> = {}): Promise<string> =>
    (
      await prisma.spool.create({
        data: { materialId, manufacturerId, inventoryId: inventory.id, colorName: "Schwarz", colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 1000, ...over }
      })
    ).id;

  const sync = (spools: BambuSpool[] = [cloud()], decisions: Record<string, string | null> = {}) =>
    syncInventoryFromCloud(inventory.id, spools, actor, inventory, decisions);
  const count = () => prisma.spool.count();

  before(async () => {
    await resetInventoryData();
    ({ materialId, manufacturerId } = await createCatalogEntries());
  });

  beforeEach(async () => {
    await prisma.printer.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.inventory.deleteMany();
    inventory = await createInventoryWithMembers("Erkennung", []);
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("fragt auch bei voellig anderer Farbe nach, solange eine unbenutzte Spule im Lager liegt", async () => {
    const spoolId = await stock({ colorName: "Rot", colorHex: "#FF0000" });
    const summary = await sync();
    assert.deepEqual([summary.created, summary.pending.length, await count()], [0, 1, 1]);
    assert.deepEqual(summary.pending[0]?.others.map((entry) => entry.spoolId), [spoolId]);
  });

  it("legt ohne jede unbenutzte Spule weiterhin sofort an", async () => {
    await stock({ openedAt: new Date(), remainingWeightG: 300, colorName: "Rot", colorHex: "#FF0000" });
    const summary = await sync();
    assert.deepEqual([summary.created, summary.pending.length], [1, 0]);
  });

  it("findet eine vorher von Hand als geoeffnet markierte Spule und verbindet sie", async () => {
    const openedAt = new Date("2026-12-01T10:00:00Z");
    const spoolId = await stock({ openedAt });
    assert.deepEqual((await sync()).pending[0]?.candidates.map((entry) => entry.spoolId), [spoolId]);
    const answered = await sync([cloud()], { "cloud-1": spoolId });
    assert.deepEqual([answered.linked, await count()], [1, 1]);
    const spool = await prisma.spool.findUniqueOrThrow({ where: { id: spoolId } });
    assert.deepEqual([spool.bambuCloudId, spool.openedAt?.toISOString()], ["cloud-1", openedAt.toISOString()]);
  });

  it("findet die Spule auch unter einem allgemeinen Material gleichen Namens", async () => {
    const generic =
      (await prisma.material.findFirst({ where: { name: "Test PLA", manufacturerId: null } })) ??
      (await prisma.material.create({ data: { name: "Test PLA", printTempMinC: 190, printTempMaxC: 220 } }));
    const spoolId = await stock({ materialId: generic.id });
    assert.deepEqual((await sync()).pending[0]?.candidates.map((entry) => entry.spoolId), [spoolId]);
    await prisma.spool.deleteMany();
    await prisma.material.delete({ where: { id: generic.id } });
  });

  it("legt bei einer ungueltig gewordenen Wahl nichts an, sondern fragt erneut", async () => {
    const spoolId = await stock();
    await prisma.spool.update({ where: { id: spoolId }, data: { bambuCloudId: "schon-vergeben" } });
    const summary = await sync([cloud(), cloud({ id: "schon-vergeben" })], { "cloud-1": spoolId });
    assert.deepEqual([summary.created, summary.linked, summary.pending.map((entry) => entry.cloudId), await count()], [0, 0, ["cloud-1"], 1]);
  });

  it("verbindet eine Spule nie zweimal: bekommen zwei Cloud-Spulen dieselbe Antwort, wird die zweite erneut gefragt", async () => {
    const spoolId = await stock();
    const summary = await sync([cloud(), cloud({ id: "cloud-2" })], { "cloud-1": spoolId, "cloud-2": spoolId });
    assert.deepEqual([summary.linked, summary.created, summary.pending.map((entry) => entry.cloudId), await count()], [1, 0, ["cloud-2"], 1]);
  });

  it("legt eine Cloud-Spule nicht noch einmal an, die ein Lager am geteilten Drucker schon fuehrt", async () => {
    const other = await createInventoryWithMembers("Anderes Lager", []);
    const printer = await createPrinterIn(inventory.id);
    await prisma.printerShare.create({ data: { printerId: printer.id, inventoryId: other.id } });
    await stock({ inventoryId: other.id, bambuCloudId: "cloud-1", openedAt: new Date() });
    const summary = await sync();
    assert.deepEqual([summary.created, summary.pending.length, summary.skipped, await count()], [0, 0, 1, 1]);
  });

  it("laesst sich von einem fremden Lager ohne gemeinsamen Drucker nicht beeinflussen", async () => {
    const stranger = await createInventoryWithMembers("Fremd", []);
    await stock({ inventoryId: stranger.id, bambuCloudId: "cloud-1", openedAt: new Date() });
    const summary = await sync();
    assert.deepEqual([summary.created, summary.skipped, await count()], [1, 0, 2]);
  });

  it("legt bei zwei gleichzeitigen Abgleichen nur eine Spule an", async () => {
    await Promise.all([sync(), sync()]);
    assert.equal(await count(), 1);
  });

  it("erkennt eine in der Cloud neu eingetragene Spule (alter Eintrag verschwunden) und holt die alte zurueck", async () => {
    const spoolId = await stock({ openedAt: new Date(), remainingWeightG: 400, bambuCloudId: "alt" });
    const fresh = cloud({ id: "neu", netWeight: 400 });
    const first = await sync([fresh]);
    assert.deepEqual([first.created, first.pending[0]?.candidates.map((entry) => [entry.spoolId, entry.archived])], [0, [[spoolId, true]]]);
    const second = await sync([fresh], { neu: spoolId });
    assert.deepEqual([second.restored, await count()], [1, 1]);
    const spool = await prisma.spool.findUniqueOrThrow({ where: { id: spoolId } });
    assert.deepEqual([spool.bambuCloudId, spool.archivedAt], ["neu", null]);
  });

  it("'Bestand aufraeumen' findet auch eine als geoeffnet markierte, noch volle Spule", async () => {
    const spoolId = await stock({ openedAt: new Date() });
    const duplicate = await stock({ openedAt: new Date(), bambuCloudId: "cloud-1", remainingWeightG: 900 });
    const { rows } = await cleanupOverview(inventory.id);
    assert.deepEqual(rows.map((row) => [row.cloud.spoolId, row.candidates.map((entry) => entry.spoolId)]), [[duplicate, [spoolId]]]);
    assert.equal(await mergeSpools(inventory.id, { merges: [{ cloudSpoolId: duplicate, targetSpoolId: spoolId }] }, actor), 1);
    const spool = await prisma.spool.findUniqueOrThrow({ where: { id: spoolId } });
    assert.deepEqual([spool.bambuCloudId, spool.remainingWeightG, await count()], ["cloud-1", 900, 1]);
  });
});
