import type { BambuSyncQuestion } from "@filapilot/shared";
import {
  createSpoolFromCloud,
  findCatalogMaterial,
  findManufacturerId,
  linkExistingUnopenedSpool,
  type ImportContext,
  type MappedSpool
} from "./bambuImportService.js";
import { findUnopenedCandidates } from "./unopenedSpoolMatch.js";

// Eine neue Spule aus der Cloud: Gibt es im Bestand ungeoeffnete Spulen, die dieselbe sein koennten, entscheidet der Abgleich nicht
// selbst, sondern liefert eine Rueckfrage (und legt NICHTS an, auch keinen Hersteller und kein Material). Ohne passende Spule gibt
// es nichts zu fragen: null.
export async function questionForNewSpool(context: ImportContext, spool: MappedSpool): Promise<BambuSyncQuestion | null> {
  const manufacturerId = findManufacturerId(context, spool);
  const material = manufacturerId ? findCatalogMaterial(context, spool, manufacturerId) : undefined;
  if (!manufacturerId || !material) {
    return null;
  }
  const candidates = await findUnopenedCandidates(context.tx, context.inventoryId, manufacturerId, material.id, spool.colorHex);
  if (candidates.length === 0) {
    return null;
  }
  return {
    cloudId: spool.cloudId,
    label: `${spool.vendor} ${spool.materialName} ${spool.colorName}`,
    colorHex: spool.colorHex,
    remainingG: spool.remainingG,
    totalG: spool.totalG,
    candidates: candidates.map((candidate) => ({
      spoolId: candidate.id,
      label: candidate.colorName,
      colorHex: candidate.colorHex,
      closeColor: candidate.closeColor,
      location: candidate.location,
      purchasedAt: candidate.purchasedAt?.toISOString() ?? null,
      purchasePriceCents: candidate.purchasePriceCents
    }))
  };
}

// Die Antwort des Benutzers: eine ungeoeffnete Spule verknuepfen (wird serverseitig erneut geprueft - Lager, ungeoeffnet, noch nicht
// verknuepft; sonst wird neu angelegt) oder null = als neue Spule anlegen.
export async function applyDecision(context: ImportContext, spool: MappedSpool, targetSpoolId: string | null): Promise<"created" | "linked"> {
  if (targetSpoolId) {
    return linkExistingUnopenedSpool(context, spool, targetSpoolId);
  }
  await createSpoolFromCloud(context, spool);
  return "created";
}
