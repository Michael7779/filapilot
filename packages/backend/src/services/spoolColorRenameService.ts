import { importColorName, legacyNearestColorName, nearestColorName } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { SYSTEM_ACTOR, recordAudit } from "./auditService.js";

// Korrektur aelterer Bambu-Cloud-Importe, bei jeder neuen Katalog-Version: Bis 0.26.0 wurde der Farbname im RGB-Raum bestimmt
// (ein helles Gruen als "Grau"), bis 0.30.x kam noch der allgemeine Name ("Grau", "Hellgruen"), weil der Katalog die Shop-Namen
// (Nardo-Grau, Grasgruen) noch nicht kannte. Betroffen sind NUR Spulen aus der Cloud (bambuCloudId), deren Name genau einem dieser
// automatisch vergebenen Namen fuer ihren Farbwert entspricht UND deren Farbwert jetzt genau einer Shop-Farbe entspricht - ein von
// Hand geaenderter Name wird nie angefasst. lastModifiedAt bleibt unveraendert (automatische Korrektur, keine inhaltliche Aenderung
// durch einen Nutzer); jede Umbenennung steht im Protokoll.
export async function renameLegacyImportColors(): Promise<number> {
  const spools = await prisma.spool.findMany({
    where: { bambuCloudId: { not: null }, colorHex: { not: null } },
    select: {
      id: true,
      colorName: true,
      colorHex: true,
      manufacturer: { select: { name: true } },
      material: { select: { name: true } },
      inventory: { select: { id: true, name: true } }
    }
  });
  let renamed = 0;
  for (const spool of spools) {
    const hex = spool.colorHex?.toUpperCase() ?? null;
    if (!hex || (spool.colorName !== legacyNearestColorName(hex) && spool.colorName !== nearestColorName(hex))) {
      continue;
    }
    const newName = importColorName(hex, spool.manufacturer.name, spool.material.name);
    if (newName === spool.colorName) {
      continue;
    }
    await prisma.spool.update({ where: { id: spool.id }, data: { colorName: newName } });
    await recordAudit({
      actor: SYSTEM_ACTOR,
      action: "EVENT",
      area: "SPOOL",
      entityId: spool.id,
      inventory: spool.inventory,
      description: `${spool.manufacturer.name} ${spool.material.name}: Farbname vom Import neu zugeordnet (${spool.colorName} -> ${newName})`
    });
    renamed += 1;
  }
  return renamed;
}
