import type { BambuSyncQuestion } from "@filapilot/shared";
import { createSpoolFromCloud, findCatalogMaterial, findManufacturerId, linkExistingUnopenedSpool, type ImportContext } from "./bambuImportService.js";
import { type MappedSpool } from "./bambuSpoolMapping.js";
import { findArchivedCloudCandidates, isFullSpool, restoreArchivedSpool } from "./archivedSpoolRestore.js";
import { findUnopenedCandidates, type UnopenedCandidate } from "./unopenedSpoolMatch.js";

// Eine neue Spule aus der Cloud: Gibt es im Bestand ungeoeffnete Spulen, die dieselbe sein koennten, entscheidet der Abgleich nicht
// selbst, sondern liefert eine Rueckfrage (und legt NICHTS an, auch keinen Hersteller und kein Material). Ohne passende Spule gibt
// es nichts zu fragen: null.
export async function questionForNewSpool(context: ImportContext, spool: MappedSpool): Promise<BambuSyncQuestion | null> {
  const manufacturerId = findManufacturerId(context, spool);
  const material = manufacturerId ? findCatalogMaterial(context, spool, manufacturerId) : undefined;
  if (!manufacturerId || !material) {
    return null;
  }
  const unopened = await findUnopenedCandidates(context.tx, context.inventoryId, manufacturerId, material.id, spool.colorHex);
  // Eine angebrochene Cloud-Spule kann auch eine zurueckgekehrte sein, die in der Cloud geloescht und deshalb archiviert wurde
  const archived = isFullSpool(spool.remainingG, spool.totalG) ? [] : await findArchivedCloudCandidates(context.tx, context.inventoryId, manufacturerId, material.id, spool.colorHex);
  const candidates: { entry: UnopenedCandidate; archived: boolean }[] = [
    ...unopened.map((entry) => ({ entry, archived: false })),
    ...archived.map((entry) => ({ entry, archived: true }))
  ];
  if (candidates.length === 0) {
    return null;
  }
  return {
    cloudId: spool.cloudId,
    label: `${spool.vendor} ${spool.materialName} ${spool.colorName}`,
    colorHex: spool.colorHex,
    remainingG: spool.remainingG,
    totalG: spool.totalG,
    candidates: candidates.map(({ entry, archived: isArchived }) => ({
      spoolId: entry.id,
      label: entry.colorName,
      colorHex: entry.colorHex,
      closeColor: entry.closeColor,
      location: entry.location,
      purchasedAt: entry.purchasedAt?.toISOString() ?? null,
      purchasePriceCents: entry.purchasePriceCents,
      archived: isArchived
    }))
  };
}

// Die Antwort des Benutzers: eine archivierte Spule zurueckholen oder eine ungeoeffnete verknuepfen (beides wird serverseitig erneut
// geprueft - Lager, Zustand, noch nicht verknuepft; sonst wird neu angelegt) oder null = als neue Spule anlegen.
export async function applyDecision(context: ImportContext, spool: MappedSpool, targetSpoolId: string | null): Promise<"created" | "linked" | "restored"> {
  if (targetSpoolId && (await restoreArchivedSpool(context, spool, targetSpoolId))) {
    return "restored";
  }
  if (targetSpoolId) {
    return linkExistingUnopenedSpool(context, spool, targetSpoolId);
  }
  await createSpoolFromCloud(context, spool);
  return "created";
}
