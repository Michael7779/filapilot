import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/prisma.js";
import { ensureCatalog } from "../../src/services/catalogService.js";

// Befund 2026-12-17: Cloud-Spulen, die zwischen 0.26.1 und 0.30 angelegt wurden, tragen den allgemeinen Farbnamen
// ("Grau", "Hellgruen"), obwohl der Katalog fuer ihren Farbwert inzwischen den Shop-Namen kennt (Nardo-Grau, Grasgruen).
describe("Katalog-Update 7: allgemeine Farbnamen von Cloud-Spulen werden durch den Shop-Namen ersetzt", () => {
  let inventoryId = "";
  const ids: Record<string, string> = {};

  async function spool(key: string, over: { colorName: string; colorHex: string | null; bambuCloudId: string | null }, materialId: string, manufacturerId: string): Promise<void> {
    ids[key] = (
      await prisma.spool.create({
        data: { inventoryId, initialWeightG: 1000, remainingWeightG: 500, lastModifiedAt: new Date("2026-01-01"), materialId, manufacturerId, ...over },
        select: { id: true }
      })
    ).id;
  }

  before(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.inventory.deleteMany();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    const bambu = await prisma.manufacturer.create({ data: { name: "Bambu Lab" } });
    const matte = await prisma.material.create({ data: { name: "PLA Matte", manufacturerId: bambu.id, printTempMinC: 190, printTempMaxC: 230, bedTempC: 45 } });
    inventoryId = (await prisma.inventory.create({ data: { name: "Farb-Lager" } })).id;
    await spool("grau", { colorName: "Grau", colorHex: "#757575", bambuCloudId: "c1" }, matte.id, bambu.id);
    await spool("gruen", { colorName: "Hellgrün", colorHex: "#61C680", bambuCloudId: "c2" }, matte.id, bambu.id);
    await spool("manuell", { colorName: "Mein Lieblingsgrau", colorHex: "#757575", bambuCloudId: "c3" }, matte.id, bambu.id);
    await spool("ohneCloud", { colorName: "Grau", colorHex: "#757575", bambuCloudId: null }, matte.id, bambu.id);
    await spool("keinTreffer", { colorName: "Rot", colorHex: "#E04343", bambuCloudId: "c4" }, matte.id, bambu.id);
    await spool("ohneFarbe", { colorName: "Unbekannt", colorHex: null, bambuCloudId: "c5" }, matte.id, bambu.id);
    await prisma.settings.upsert({ where: { id: 1 }, update: { catalogVersion: 6 }, create: { id: 1, backupFolderPath: "backup-test", catalogVersion: 6 } });
  });

  after(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.inventory.deleteMany();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    await prisma.$disconnect();
  });

  const nameOf = async (key: string): Promise<string | undefined> => (await prisma.spool.findUnique({ where: { id: ids[key] ?? "" } }))?.colorName;

  it("benennt nur automatisch vergebene Namen mit genauem Treffer im Katalog um und laesst alles andere unberuehrt", async () => {
    await ensureCatalog();
    assert.equal(await nameOf("grau"), "Nardo-Grau");
    assert.equal(await nameOf("gruen"), "Grasgrün");
    assert.equal(await nameOf("manuell"), "Mein Lieblingsgrau");
    assert.equal(await nameOf("ohneCloud"), "Grau");
    assert.equal(await nameOf("keinTreffer"), "Rot");
    assert.equal(await nameOf("ohneFarbe"), "Unbekannt");
  });

  it("protokolliert je Umbenennung und laesst lastModifiedAt unveraendert", async () => {
    const spoolRow = await prisma.spool.findUnique({ where: { id: ids.grau ?? "" } });
    assert.equal(spoolRow?.lastModifiedAt?.toISOString(), "2026-01-01T00:00:00.000Z");
    assert.equal(await prisma.auditLog.count({ where: { area: "SPOOL", action: "EVENT", description: { contains: "Farbname vom Import neu zugeordnet" } } }), 2);
  });

  it("laeuft nur einmal je Katalog-Version", async () => {
    await prisma.spool.update({ where: { id: ids.grau ?? "" }, data: { colorName: "Grau" } });
    await ensureCatalog();
    assert.equal(await nameOf("grau"), "Grau");
  });
});
