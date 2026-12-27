// Legt doppelt angelegte Materialien zusammen: gibt es von einem Hersteller ein mitgeliefertes Material UND daneben dasselbe
// in anderer Schreibweise (frueher aus der Bambu-Cloud angelegt, mit Standard-Temperaturen), wandern Spulen und Wuensche zum
// mitgelieferten und das doppelte verschwindet. Selbst angelegte Materialien mit eigenem Namen bleiben unberuehrt.
import { prisma } from "../prisma.js";
import { logger } from "../logger.js";
import { SYSTEM_ACTOR, recordAudit } from "./auditService.js";
import { catalogMaterialName } from "./materialNames.js";

interface Double {
  id: string;
  name: string;
  keepId: string;
  keepName: string;
  vendor: string;
}

async function findDoubles(): Promise<Double[]> {
  const materials = await prisma.material.findMany({
    where: { manufacturerId: { not: null } },
    select: { id: true, name: true, manufacturerId: true, manufacturer: { select: { name: true } } }
  });
  const byName = new Map(materials.map((material) => [`${material.manufacturerId ?? ""}|${material.name}`, material.id]));
  return materials.flatMap((material) => {
    const vendor = material.manufacturer?.name ?? "";
    const keepName = catalogMaterialName(vendor, material.name);
    const keepId = keepName === null || keepName === material.name ? undefined : byName.get(`${material.manufacturerId ?? ""}|${keepName}`);
    return keepName !== null && keepId !== undefined ? [{ id: material.id, name: material.name, keepId, keepName, vendor }] : [];
  });
}

export async function mergeMisspelledMaterials(): Promise<number> {
  const doubles = await findDoubles();
  for (const double of doubles) {
    const move = { where: { materialId: double.id }, data: { materialId: double.keepId } };
    const [spools, wishes] = await prisma.$transaction([
      prisma.spool.updateMany(move),
      prisma.wishlistItem.updateMany(move),
      prisma.material.delete({ where: { id: double.id } })
    ]);
    const description = `${double.vendor}: doppeltes Material „${double.name}“ mit „${double.keepName}“ zusammengelegt (${spools.count} Spulen, ${wishes.count} Wünsche)`;
    await recordAudit({ actor: SYSTEM_ACTOR, action: "EVENT", area: "MATERIAL", description });
    logger.info(description);
  }
  return doubles.length;
}
