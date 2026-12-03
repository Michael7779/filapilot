import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { BambuSpool } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import { syncInventoryFromCloud } from "../../src/services/bambuSyncService.js";
import { createCatalogEntries, createInventoryWithMembers, resetInventoryData } from "../helpers/fixtures.js";

// Neue Spulen aus der Bambu-Cloud bekommen die Standardwerte: Leergewicht des Herstellers, Lagerort des Lagers (ausser sie steckt im
// Drucker) und den Preis (zuletzt bezahlt, sonst Richtpreis des Materials).
describe("Bambu-Cloud: Standardwerte fuer neu angelegte Spulen", () => {
  let inventoryId = "";
  let materialId = "";
  let manufacturerId = "";

  const cloud = (over: Partial<BambuSpool> = {}): BambuSpool => ({
    id: "cloud-neu",
    filamentVendor: "Test Hersteller",
    filamentType: "PLA",
    filamentName: "Test PLA",
    color: "#0000FFFF",
    netWeight: 800,
    totalNetWeight: 1000,
    status: 0,
    inPrinter: false,
    deviceName: null,
    ...over
  });
  const sync = (spool: BambuSpool) => syncInventoryFromCloud(inventoryId, [spool], { id: null, username: "system" }, { id: inventoryId, name: "Standard" });
  const created = () => prisma.spool.findFirstOrThrow({ where: { bambuCloudId: "cloud-neu" } });
  const own = (over: Record<string, unknown>) =>
    prisma.spool.create({
      data: { materialId, manufacturerId, inventoryId, colorName: "Rot", colorHex: "#FF0000", initialWeightG: 1000, remainingWeightG: 500, openedAt: new Date(), ...over }
    });

  before(async () => {
    await resetInventoryData();
    ({ materialId, manufacturerId } = await createCatalogEntries());
  });

  beforeEach(async () => {
    await prisma.spool.deleteMany();
    await prisma.inventory.deleteMany();
    inventoryId = (await createInventoryWithMembers("Standard", [])).id;
    await prisma.inventory.update({ where: { id: inventoryId }, data: { defaultLocation: "Regal A" } });
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: 250 } });
    await prisma.material.update({ where: { id: materialId }, data: { priceWithSpoolCents: 2500, priceRefillCents: 1900 } });
  });

  after(async () => {
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: null } });
    await prisma.material.update({ where: { id: materialId }, data: { priceWithSpoolCents: null, priceRefillCents: null } });
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("uebernimmt Leergewicht, Lagerort und Richtpreis", async () => {
    await sync(cloud());
    const spool = await created();
    assert.deepEqual([spool.tareWeightG, spool.location, spool.purchasePriceCents], [250, "Regal A", 2500]);
  });

  it("nimmt den zuletzt bezahlten Preis desselben Materials vor dem Richtpreis, auch von Nachfuellungen", async () => {
    await own({ purchasePriceCents: 1700, createdAt: new Date("2026-01-01") });
    await own({ purchasePriceCents: 1599, isRefill: true, createdAt: new Date("2026-06-01") });
    await sync(cloud());
    assert.equal((await created()).purchasePriceCents, 1599);
  });

  it("setzt kein Leergewicht, wenn das Lager es ausgeschaltet hat", async () => {
    await prisma.inventory.update({ where: { id: inventoryId }, data: { tareWeightEnabled: false } });
    await sync(cloud());
    const spool = await created();
    assert.deepEqual([spool.tareWeightG, spool.location], [null, "Regal A"]);
  });

  it("behaelt den Druckernamen als Lagerort, wenn die Spule im Drucker steckt, und laesst Unbekanntes leer", async () => {
    await prisma.manufacturer.update({ where: { id: manufacturerId }, data: { defaultTareWeightG: null } });
    await prisma.material.update({ where: { id: materialId }, data: { priceWithSpoolCents: null, priceRefillCents: null } });
    await sync(cloud({ inPrinter: true, deviceName: "P1S" }));
    const spool = await created();
    assert.deepEqual([spool.tareWeightG, spool.location, spool.purchasePriceCents], [null, "P1S", null]);
  });
});
