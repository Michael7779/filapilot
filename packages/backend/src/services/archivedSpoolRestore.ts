import type { Prisma } from "@prisma/client";
import type { BambuSyncCandidate } from "@filapilot/shared";
import { rankByColor } from "./unopenedSpoolMatch.js";
import { materialKey } from "./materialNames.js";
import type { SeenSpool } from "./spoolRecognition.js";
import { noteToAdopt, type MappedSpool } from "./bambuSpoolMapping.js";
import { type ImportContext } from "./bambuImportService.js";
import { recordWeightChange } from "./spoolWeightLog.js";

type Db = Pick<Prisma.TransactionClient, "spool">;

// Eine volle Spule (Restgewicht = Ursprungsgewicht) ist eine neue, ungeoeffnete Spule: dafuer ist die Rueckfrage nach einer ungeoeffneten
// Spule im Bestand zustaendig. Nur eine angebrochene Cloud-Spule kann eine zurueckgekehrte, in der Cloud geloeschte Spule sein.
export function isFullSpool(remainingG: number, totalG: number): boolean {
  return remainingG >= totalG;
}

export interface ReturningSpool {
  id: string;
  inventoryId: string;
  manufacturerId: string;
  materialName: string;
  colorHex: string | null;
  colorName: string;
  location: string | null;
  purchasedAt: Date | null;
  purchasePriceCents: number | null;
}

// Spulen, deren Cloud-Eintrag geloescht wurde (nicht von Hand archivierte!): schon archiviert, oder er fehlt in diesem Abgleich
// zum ersten Mal - wer eine Spule in Bambu loescht und neu eintraegt, tut das meist innerhalb eines Abgleich-Abstands.
// Nur Spulen, die dieses Bambu-Konto kennt. Die juengst archivierte steht vorn.
export async function findReturningSpools(db: Db, inventoryIds: string[], accountInventoryId: string, presentCloudIds: string[]): Promise<ReturningSpool[]> {
  const spools = await db.spool.findMany({
    where: {
      inventoryId: { in: inventoryIds },
      bambuCloudId: { not: null, notIn: presentCloudIds },
      transferId: null,
      AND: [
        { OR: [{ archivedAt: null }, { archiveReason: "CLOUD_REMOVED" }] },
        { OR: [{ inventoryId: accountInventoryId, bambuAccountInventoryId: null }, { bambuAccountInventoryId: accountInventoryId }] }
      ]
    },
    select: {
      id: true,
      inventoryId: true,
      manufacturerId: true,
      material: { select: { name: true } },
      colorHex: true,
      colorName: true,
      location: true,
      purchasedAt: true,
      purchasePriceCents: true
    },
    orderBy: { archivedAt: "desc" },
    take: 500
  });
  return spools.map(({ material, ...spool }) => ({ ...spool, materialName: material.name }));
}

// Die zurueckgekehrten Spulen, die zu einer neuen Cloud-Spule passen koennten: gleicher Hersteller und Material, aehnliche Farbe
// (Spulen ohne bekannte Farbe bleiben dabei).
export function returningFor(spools: readonly ReturningSpool[], seen: SeenSpool): { inventoryId: string; candidate: BambuSyncCandidate }[] {
  const matching = spools.filter((spool) => spool.manufacturerId === seen.manufacturerId && materialKey(spool.materialName) === materialKey(seen.materialName));
  return rankByColor(matching, seen.colorHex).map((spool) => ({
    inventoryId: spool.inventoryId,
    candidate: {
      spoolId: spool.id,
      label: spool.colorName,
      colorHex: spool.colorHex,
      closeColor: spool.closeColor,
      exact: false,
      openedRemainingG: null,
      location: spool.location,
      purchasedAt: spool.purchasedAt?.toISOString() ?? null,
      purchasePriceCents: spool.purchasePriceCents,
      archived: true
    }
  }));
}

// Holt eine archivierte Spule zurueck und verknuepft sie mit der neuen Cloud-ID statt eine zweite anzulegen: Verlauf und Angaben bleiben
// erhalten, das Restgewicht kommt aus der Cloud. Die Ziel-Spule wird serverseitig erneut geprueft (Lager, in der Cloud geloescht
// archiviert, noch mit der alten Cloud-ID); sonst false und es passiert nichts - der Aufrufer legt dann neu an.
export async function restoreArchivedSpool(context: ImportContext, spool: MappedSpool, targetSpoolId: string): Promise<boolean> {
  const target = await context.tx.spool.findUnique({
    where: { id: targetSpoolId },
    select: { id: true, inventoryId: true, archivedAt: true, archiveReason: true, transferId: true, bambuCloudId: true, remainingWeightG: true, initialWeightG: true, note: true }
  });
  if (!target || target.inventoryId !== context.inventoryId || !target.archivedAt || target.archiveReason !== "CLOUD_REMOVED" || target.transferId || !target.bambuCloudId) {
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
