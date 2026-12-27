import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import type { BambuSpool } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import { buildPreview } from "../../src/services/bambuImportPreview.js";
import { importSelected } from "../../src/services/bambuImportService.js";
import { syncInventoryFromCloud } from "../../src/services/bambuSyncService.js";
import { mergeSpools } from "../../src/services/spoolCleanupService.js";
import { moveSelectedSpools } from "../../src/services/spoolMoveService.js";
import { createCatalogEntries, createInventoryWithMembers, resetInventoryData } from "../helpers/fixtures.js";

function cloudSpool(id: string, netWeight = 500): BambuSpool {
  return {
    id,
    filamentVendor: "Test Hersteller",
    filamentType: "PLA",
    filamentName: "Test PLA",
    color: "FF0000",
    netWeight,
    totalNetWeight: 1000,
    status: 0,
    inPrinter: false,
    deviceName: null
  };
}

// Eine Spule, die in ein anderes Lager verschoben wurde, bleibt dem Bambu-Konto des alten Lagers bekannt.
describe("Bambu-Cloud und verschobene Spulen", () => {
  const actor = { id: null, username: "system" };
  let home = { id: "", name: "" };
  let other = { id: "", name: "" };
  let spoolId = "";

  const spool = () => prisma.spool.findUniqueOrThrow({ where: { id: spoolId } });
  const total = (): Promise<number> => prisma.spool.count();
  const sync = (inventory: { id: string; name: string }, cloud: BambuSpool[]) => syncInventoryFromCloud(inventory.id, cloud, actor, inventory);
  const move = (from: { id: string }, to: { id: string }) => moveSelectedSpools({ inventoryId: from.id, targetInventoryId: to.id, spoolIds: [spoolId] }, actor);

  before(async () => {
    await resetInventoryData();
  });

  beforeEach(async () => {
    await resetInventoryData();
    home = await createInventoryWithMembers("Konto-Lager", []);
    other = await createInventoryWithMembers("Anderes Lager", []);
    const { materialId, manufacturerId } = await createCatalogEntries();
    spoolId = (
      await prisma.spool.create({
        data: { materialId, manufacturerId, inventoryId: home.id, colorName: "Rot", initialWeightG: 1000, remainingWeightG: 500, bambuCloudId: "cloud-moved", openedAt: new Date() }
      })
    ).id;
    await move(home, other);
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("legt die Spule beim Abgleich des alten Lagers nicht noch einmal an, fuehrt aber ihr Restgewicht nach (ab 0.81.0)", async () => {
    const summary = await sync(home, [cloudSpool("cloud-moved", 100)]);
    assert.equal(summary.created, 0);
    assert.equal(summary.pending.length, 0);
    assert.equal(await total(), 1);
    assert.deepEqual([(await spool()).remainingWeightG, (await spool()).inventoryId], [100, other.id]);
  });

  it("archiviert sie nicht, wenn im neuen Lager ein anderes Bambu-Konto verbunden ist", async () => {
    const summary = await sync(other, [cloudSpool("cloud-other")]);
    assert.equal(summary.archived, 0);
    assert.equal((await spool()).archivedAt, null);
  });

  it("aktualisiert sie, wenn das Konto des neuen Lagers sie kennt, ohne sie doppelt anzulegen", async () => {
    await sync(other, [cloudSpool("cloud-moved", 300)]);
    assert.equal((await spool()).remainingWeightG, 300);
    assert.equal(await total(), 1);
  });

  it("gleicht sie nach dem Zurueckverschieben wieder normal ab", async () => {
    await move(other, home);
    await sync(home, [cloudSpool("cloud-moved", 250)]);
    assert.equal((await spool()).remainingWeightG, 250);
  });

  it("gilt auch fuer den Import von Hand: die Vorschau zeigt sie als vorhanden, uebernommen wird nichts", async () => {
    const session = { spools: [cloudSpool("cloud-moved")] } as Parameters<typeof importSelected>[1];
    const preview = await buildPreview(home.id, session);
    assert.equal(preview.rows[0]?.alreadyImported, true);
    const summary = await importSelected(home.id, session, { cloudIds: ["cloud-moved"], updateExisting: true, linkToSpoolId: {} }, actor, home);
    assert.equal(summary.created, 0);
    assert.equal(summary.skipped, 1);
    assert.equal(await total(), 1);
  });

  it("behaelt das Konto-Lager, wenn die Spule mit einer ungeoeffneten zusammengefuehrt wird", async () => {
    const before = await spool();
    const target = await prisma.spool.create({
      data: { materialId: before.materialId, manufacturerId: before.manufacturerId, inventoryId: other.id, colorName: "Rot", initialWeightG: 1000, remainingWeightG: 1000 }
    });
    await mergeSpools(other.id, { merges: [{ cloudSpoolId: spoolId, targetSpoolId: target.id }] }, actor);
    const merged = await prisma.spool.findUniqueOrThrow({ where: { id: target.id } });
    assert.equal(merged.bambuCloudId, "cloud-moved");
    assert.equal(merged.bambuAccountInventoryId, home.id);
  });
});
