import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { BambuSpool } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import { syncInventoryFromCloud } from "../../src/services/bambuSyncService.js";
import { mergeMisspelledMaterials } from "../../src/services/materialMergeService.js";
import { cleanupOverview } from "../../src/services/spoolCleanupService.js";
import { createInventoryWithMembers, resetInventoryData } from "../helpers/fixtures.js";

// Die Cloud schreibt "ASA-Aero", die Stammdaten "ASA Aero": das darf weder ein zweites Material noch eine zweite Spule ergeben.
describe("Materialnamen: ungeoeffnete Spule trotz anderer Schreibweise finden", () => {
  const actor = { id: null, username: "system" };
  let inventory = { id: "", name: "" };
  let bambuId = "";
  let asaAeroId = "";

  const cloud = (over: Partial<BambuSpool> = {}): BambuSpool => ({
    id: "cloud-aero",
    filamentVendor: "Bambu Lab",
    filamentType: "ASA",
    filamentName: "ASA-Aero",
    color: "#F5F1DDFF",
    netWeight: 1000,
    totalNetWeight: 1000,
    status: 0,
    inPrinter: false,
    deviceName: null,
    ...over
  });

  const material = async (name: string, manufacturerId: string): Promise<string> =>
    (
      (await prisma.material.findFirst({ where: { name, manufacturerId } })) ??
      (await prisma.material.create({ data: { name, manufacturerId, printTempMinC: 240, printTempMaxC: 280, bedTempC: 90 } }))
    ).id;

  const unopened = async (materialId: string, inventoryId = inventory.id): Promise<string> =>
    (
      await prisma.spool.create({
        data: { materialId, manufacturerId: bambuId, inventoryId, colorName: "Weiß", colorHex: "#F5F1DD", initialWeightG: 1000, remainingWeightG: 1000 }
      })
    ).id;

  const removeTestMaterials = async (): Promise<void> => {
    await prisma.material.deleteMany({ where: { name: { in: ["ASA-Aero", "ASA Sonder", "ASA Ultra"] }, spools: { none: {} } } });
  };

  before(async () => {
    await resetInventoryData();
  });

  beforeEach(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.inventory.deleteMany();
    await removeTestMaterials();
    inventory = await createInventoryWithMembers("Namen-Lager", []);
    bambuId = (await prisma.manufacturer.upsert({ where: { name: "Bambu Lab" }, update: {}, create: { name: "Bambu Lab" } })).id;
    asaAeroId = await material("ASA Aero", bambuId);
  });

  after(async () => {
    await resetInventoryData();
    await removeTestMaterials();
    await prisma.$disconnect();
  });

  it("fragt bei 'ASA-Aero' nach der ungeoeffneten 'ASA Aero'-Spule und legt weder Material noch Spule an", async () => {
    const spoolId = await unopened(asaAeroId);
    const summary = await syncInventoryFromCloud(inventory.id, [cloud()], actor, inventory);
    assert.deepEqual([summary.created, summary.materialsCreated, summary.pending.length], [0, 0, 1]);
    assert.deepEqual(summary.pending[0]?.candidates.map((entry) => entry.spoolId), [spoolId]);
  });

  it("fragt auch bei einem ganz unbekannten Namen nach gleichfarbigen Spulen derselben Art - mit Materialnamen", async () => {
    const spoolId = await unopened(asaAeroId);
    const summary = await syncInventoryFromCloud(inventory.id, [cloud({ filamentName: "ASA Ultra" })], actor, inventory);
    assert.deepEqual([summary.created, summary.materialsCreated, summary.pending.length], [0, 0, 1]);
    assert.deepEqual(summary.pending[0]?.candidates.map((entry) => [entry.spoolId, entry.label]), [[spoolId, "ASA Aero Weiß"]]);
  });

  it("bietet bei unbekanntem Namen weder andere Farben noch Spulen eines fremden Lagers an", async () => {
    const other = await createInventoryWithMembers("Fremdes Lager", []);
    await unopened(asaAeroId, other.id);
    const summary = await syncInventoryFromCloud(inventory.id, [cloud({ filamentName: "ASA Ultra", color: "#000000FF" })], actor, inventory);
    assert.deepEqual([summary.created, summary.pending.length], [1, 0]);
    const white = await syncInventoryFromCloud(inventory.id, [cloud({ id: "cloud-2", filamentName: "ASA Ultra Zwei", filamentType: "ASA" })], actor, inventory);
    assert.equal(white.pending.length, 0);
    await prisma.spool.deleteMany();
    await prisma.material.deleteMany({ where: { name: "ASA Ultra Zwei" } });
  });

  it("legt ein schon doppelt angelegtes Material mit dem mitgelieferten zusammen - Spulen und Wuensche wandern mit", async () => {
    const doubleId = await material("ASA-Aero", bambuId);
    const spoolId = await unopened(doubleId);
    const wish = await prisma.wishlistItem.create({ data: { title: "Weiß", materialId: doubleId, manufacturerId: bambuId, addedByName: "Test" } });

    assert.equal(await mergeMisspelledMaterials(), 1);

    assert.equal((await prisma.spool.findUniqueOrThrow({ where: { id: spoolId } })).materialId, asaAeroId);
    assert.equal((await prisma.wishlistItem.findUniqueOrThrow({ where: { id: wish.id } })).materialId, asaAeroId);
    assert.equal(await prisma.material.findUnique({ where: { id: doubleId } }), null);
    assert.equal(await mergeMisspelledMaterials(), 0);
  });

  it("zeigt das Paar unter 'Bestand aufraeumen' schon vor und auch nach dem Zusammenlegen", async () => {
    const doubleId = await material("ASA-Aero", bambuId);
    const cloudSpoolId = await unopened(doubleId);
    await prisma.spool.update({ where: { id: cloudSpoolId }, data: { bambuCloudId: "cloud-aero", openedAt: new Date() } });
    const spoolId = await unopened(asaAeroId);
    assert.equal((await cleanupOverview(inventory.id)).rows.length, 1);

    await mergeMisspelledMaterials();

    const { rows } = await cleanupOverview(inventory.id);
    assert.deepEqual(rows.map((row) => [row.cloud.spoolId, row.candidates.map((entry) => entry.spoolId)]), [[cloudSpoolId, [spoolId]]]);
  });

  it("ruehrt selbst angelegte Materialien und gleichnamige anderer Hersteller nicht an", async () => {
    const custom = await material("ASA Sonder", bambuId);
    const foreign = (await prisma.manufacturer.upsert({ where: { name: "Test Hersteller" }, update: {}, create: { name: "Test Hersteller" } })).id;
    const foreignDouble = await material("ASA-Aero", foreign);

    assert.equal(await mergeMisspelledMaterials(), 0);

    assert.notEqual(await prisma.material.findUnique({ where: { id: custom } }), null);
    assert.notEqual(await prisma.material.findUnique({ where: { id: foreignDouble } }), null);
  });
});
