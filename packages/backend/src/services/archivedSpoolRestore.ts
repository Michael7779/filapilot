import type { Prisma } from "@prisma/client";
import { inInventories, rankByColor, type UnopenedCandidate } from "./unopenedSpoolMatch.js";
import { noteToAdopt, type MappedSpool } from "./bambuSpoolMapping.js";
import { type ImportContext } from "./bambuImportService.js";
import { recordWeightChange } from "./spoolWeightLog.js";

type Db = Pick<Prisma.TransactionClient, "spool">;

// Eine volle Spule (Restgewicht = Ursprungsgewicht) ist eine neue, ungeoeffnete Spule: dafuer ist die Rueckfrage nach einer ungeoeffneten
// Spule im Bestand zustaendig. Nur eine angebrochene Cloud-Spule kann eine zurueckgekehrte, in der Cloud geloeschte Spule sein.
export function isFullSpool(remainingG: number, totalG: number): boolean {
  return remainingG >= totalG;
}

// Archivierte Spulen, die in der Cloud geloescht wurden (nicht von Hand archivierte!) und zu einer neuen Cloud-Spule passen koennten:
// gleiches Lager, Hersteller und Material, aehnliche Farbe (Spulen ohne bekannte Farbe bleiben dabei). Die juengst archivierte steht bei
// gleichem Farbabstand vorn.
export async function findArchivedCloudCandidates(
  db: Db,
  inventoryId: string | string[],
  manufacturerId: string,
  materialId: string,
  colorHex: string | null
): Promise<UnopenedCandidate[]> {
  const spools = await db.spool.findMany({
    where: { inventoryId: inInventories(inventoryId), manufacturerId, materialId, archivedAt: { not: null }, archiveReason: "CLOUD_REMOVED", bambuCloudId: { not: null } },
    select: { id: true, inventoryId: true, colorHex: true, colorName: true, location: true, purchasedAt: true, purchasePriceCents: true },
    orderBy: { archivedAt: "desc" },
    take: 50
  });
  return rankByColor(spools, colorHex);
}

// Holt eine archivierte Spule zurueck und verknuepft sie mit der neuen Cloud-ID statt eine zweite anzulegen: Verlauf und Angaben bleiben
// erhalten, das Restgewicht kommt aus der Cloud. Die Ziel-Spule wird serverseitig erneut geprueft (Lager, in der Cloud geloescht
// archiviert, noch mit der alten Cloud-ID); sonst false und es passiert nichts - der Aufrufer legt dann neu an.
export async function restoreArchivedSpool(context: ImportContext, spool: MappedSpool, targetSpoolId: string): Promise<boolean> {
  const target = await context.tx.spool.findUnique({
    where: { id: targetSpoolId },
    select: { id: true, inventoryId: true, archivedAt: true, archiveReason: true, bambuCloudId: true, remainingWeightG: true, initialWeightG: true, note: true }
  });
  if (!target || target.inventoryId !== context.inventoryId || !target.archivedAt || target.archiveReason !== "CLOUD_REMOVED" || !target.bambuCloudId) {
    return false;
  }
  const remaining = Math.min(spool.remainingG, target.initialWeightG);
  const note = noteToAdopt(target.note, spool.note);
  await context.tx.spool.update({
    where: { id: target.id },
    data: {
      bambuCloudId: spool.cloudId,
      archivedAt: null,
      archiveReason: null,
      remainingWeightG: remaining,
      lastModifiedAt: new Date(),
      ...(note ? { note } : {}),
      ...(context.accountInventoryId ? { bambuAccountInventoryId: context.accountInventoryId } : {})
    }
  });
  await recordWeightChange(
    { spoolId: target.id, inventoryId: context.inventoryId, before: target.remainingWeightG, after: remaining, source: "CLOUD_IMPORT" },
    context.tx
  );
  context.auditEvents.push({
    spoolId: target.id,
    action: "EVENT",
    description: `${spool.vendor} ${spool.materialName} ${spool.colorName}: wieder in der Bambu-Cloud, aus dem Archiv zurückgeholt statt neu angelegt`
  });
  return true;
}
