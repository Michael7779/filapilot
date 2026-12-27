import type { BambuSyncQuestion } from "@filapilot/shared";
import { createSpoolFromCloud, findCatalogMaterial, findManufacturerId, linkExistingUnopenedSpool, type ImportContext } from "./bambuImportService.js";
import { type MappedSpool } from "./bambuSpoolMapping.js";
import { findArchivedCloudCandidates, isFullSpool, restoreArchivedSpool } from "./archivedSpoolRestore.js";
import type { SyncTargets } from "./bambuSyncTargets.js";
import { findSameColorUnopened, findUnopenedCandidates, type UnopenedCandidate } from "./unopenedSpoolMatch.js";

type Candidate = { entry: UnopenedCandidate; archived: boolean };

async function candidatesFor(context: ImportContext, spool: MappedSpool, inventoryIds: string[]): Promise<Candidate[]> {
  const manufacturerId = findManufacturerId(context, spool);
  const material = manufacturerId ? findCatalogMaterial(context, spool, manufacturerId) : undefined;
  if (!manufacturerId) {
    return [];
  }
  if (!material) {
    const similar = await findSameColorUnopened(context.tx, inventoryIds, manufacturerId, spool.typeName, spool.colorHex);
    return similar.map((entry) => ({ entry, archived: false }));
  }
  const unopened = await findUnopenedCandidates(context.tx, inventoryIds, manufacturerId, material.id, spool.colorHex);
  // Eine angebrochene Cloud-Spule kann auch eine zurueckgekehrte sein, die in der Cloud geloescht und deshalb archiviert wurde
  const archived = isFullSpool(spool.remainingG, spool.totalG) ? [] : await findArchivedCloudCandidates(context.tx, inventoryIds, manufacturerId, material.id, spool.colorHex);
  return [...unopened.map((entry) => ({ entry, archived: false })), ...archived.map((entry) => ({ entry, archived: true }))];
}

// Eine neue Spule aus der Cloud: Gibt es im Bestand ungeoeffnete Spulen, die dieselbe sein koennten, entscheidet der Abgleich nicht
// selbst, sondern liefert eine Rueckfrage (und legt NICHTS an, auch keinen Hersteller und kein Material). Bei geteilten Druckern
// wird immer gefragt, weil die Spule in jedem der Lager liegen kann. Sonst ohne passende Spule: nichts zu fragen (null).
export async function questionForNewSpool(context: ImportContext, spool: MappedSpool, targets: SyncTargets): Promise<BambuSyncQuestion | null> {
  const candidates = await candidatesFor(context, spool, targets.inventories.map((inventory) => inventory.id));
  if (candidates.length === 0 && !targets.shared) {
    return null;
  }
  const nameOf = (id: string): string => targets.inventories.find((inventory) => inventory.id === id)?.name ?? "";
  return {
    cloudId: spool.cloudId,
    label: `${spool.vendor} ${spool.materialName} ${spool.colorName}`,
    colorHex: spool.colorHex,
    remainingG: spool.remainingG,
    totalG: spool.totalG,
    candidates: candidates.map(({ entry, archived }) => ({
      spoolId: entry.id,
      label: entry.materialName ? `${entry.materialName} ${entry.colorName}` : entry.colorName,
      colorHex: entry.colorHex,
      closeColor: entry.closeColor,
      location: entry.location,
      purchasedAt: entry.purchasedAt?.toISOString() ?? null,
      purchasePriceCents: entry.purchasePriceCents,
      archived,
      ...(targets.shared ? { inventoryName: nameOf(entry.inventoryId) } : {})
    })),
    ...(targets.shared ? { targets: targets.inventories.map((inventory) => ({ inventoryId: inventory.id, name: inventory.name })) } : {})
  };
}

type Outcome = "created" | "linked" | "restored";

async function decide(context: ImportContext, spool: MappedSpool, targetSpoolId: string | null): Promise<Outcome> {
  if (targetSpoolId && (await restoreArchivedSpool(context, spool, targetSpoolId))) {
    return "restored";
  }
  if (targetSpoolId) {
    return linkExistingUnopenedSpool(context, spool, targetSpoolId);
  }
  await createSpoolFromCloud(context, spool);
  return "created";
}

// Die Antwort des Benutzers: eine archivierte Spule zurueckholen oder eine ungeoeffnete verknuepfen (beides wird serverseitig erneut
// geprueft - Lager, Zustand, noch nicht verknuepft; sonst wird neu angelegt) oder null = als neue Spule anlegen. Die gewaehlte Spule
// darf in einem mitnutzenden Lager liegen; eine neue Spule entsteht im Lager "destinationId" (ohne Angabe: im abgeglichenen).
export async function applyDecision(
  context: ImportContext,
  spool: MappedSpool,
  targetSpoolId: string | null,
  targets: SyncTargets,
  destinationId: string | undefined
): Promise<Outcome> {
  const chosen = targetSpoolId ? await context.tx.spool.findUnique({ where: { id: targetSpoolId }, select: { inventoryId: true } }) : null;
  const allowed = (id: string | undefined): { id: string; name: string } | undefined => targets.inventories.find((inventory) => inventory.id === id);
  const other = allowed(chosen?.inventoryId) ?? allowed(destinationId);
  if (!other || other.id === context.inventoryId) {
    return decide(context, spool, targetSpoolId);
  }
  // Anderes Lager: dort anlegen bzw. verknuepfen, das Bambu-Konto bleibt das abgeglichene; das Protokoll gehoert zum anderen Lager
  const inner: ImportContext = { ...context, inventoryId: other.id, inventoryName: other.name, accountInventoryId: context.inventoryId, auditEvents: [] };
  const outcome = await decide(inner, spool, targetSpoolId);
  context.auditEvents.push(...inner.auditEvents.map((event) => ({ ...event, inventory: other })));
  return outcome;
}
