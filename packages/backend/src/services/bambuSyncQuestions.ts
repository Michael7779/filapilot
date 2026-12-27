import type { BambuSyncQuestion, BambuSyncSummary } from "@filapilot/shared";
import { createSpoolFromCloud, findManufacturerId, linkExistingSpool, type ImportContext } from "./bambuImportService.js";
import { type MappedSpool } from "./bambuSpoolMapping.js";
import { findReturningSpools, isFullSpool, restoreArchivedSpool, returningFor, type ReturningSpool } from "./archivedSpoolRestore.js";
import type { SyncTargets } from "./bambuSyncTargets.js";
import { loadStock, recognizeSpool, toCandidate, toOption, type SeenSpool, type StockSpool } from "./spoolRecognition.js";

// Was einmal je Abgleich geladen wird, um alle neuen Spulen zu beurteilen.
interface Known {
  stock: StockSpool[];
  returning: ReturningSpool[];
}

async function loadKnown(context: ImportContext, targets: SyncTargets, presentCloudIds: string[]): Promise<Known> {
  const inventoryIds = targets.inventories.map((inventory) => inventory.id);
  const [stock, returning] = await Promise.all([
    loadStock(context.tx, inventoryIds),
    findReturningSpools(context.tx, inventoryIds, context.inventoryId, presentCloudIds)
  ]);
  return { stock, returning };
}

function seenFrom(spool: MappedSpool, manufacturerId: string | null): SeenSpool {
  return { manufacturerId, materialName: spool.materialName, typeName: spool.typeName, colorHex: spool.colorHex, colorName: spool.colorName };
}

// Eine neue Spule aus der Cloud: Solange es im Bestand etwas gibt, das sie sein koennte - eine passende oder ueberhaupt eine
// unbenutzte Spule -, entscheidet der Abgleich nicht selbst, sondern liefert eine Rueckfrage (und legt NICHTS an). Bei geteilten
// Druckern und nach einer ungueltig gewordenen Antwort ("force") wird immer gefragt. Sonst: null, es gibt nichts zu fragen.
function questionForNewSpool(
  context: ImportContext,
  spool: MappedSpool,
  targets: SyncTargets,
  known: Known,
  force: boolean
): BambuSyncQuestion | null {
  const seen = seenFrom(spool, findManufacturerId(context, spool) ?? null);
  const { likely, others } = recognizeSpool(known.stock, seen);
  // Eine angebrochene Cloud-Spule kann auch eine zurueckgekehrte sein, deren alter Cloud-Eintrag geloescht wurde
  const returned = isFullSpool(spool.remainingG, spool.totalG) ? [] : returningFor(known.returning, seen);
  if (!force && !targets.shared && likely.length + others.length + returned.length === 0) {
    return null;
  }
  const nameOf = (id: string): string | undefined => (targets.shared ? (targets.inventories.find((inventory) => inventory.id === id)?.name ?? "") : undefined);
  return {
    cloudId: spool.cloudId,
    label: `${spool.vendor} ${spool.materialName} ${spool.colorName}`,
    colorHex: spool.colorHex,
    remainingG: spool.remainingG,
    totalG: spool.totalG,
    candidates: [
      ...likely.map((entry) => toCandidate(entry, seen, nameOf(entry.inventoryId))),
      ...returned.map((entry) => ({ ...entry.candidate, ...(targets.shared ? { inventoryName: nameOf(entry.inventoryId) ?? "" } : {}) }))
    ],
    others: others.map((entry) => toOption(entry, nameOf(entry.inventoryId))),
    ...(targets.shared ? { targets: targets.inventories.map((inventory) => ({ inventoryId: inventory.id, name: inventory.name })) } : {})
  };
}

type Outcome = "created" | "linked" | "restored" | "invalid";

async function decide(context: ImportContext, spool: MappedSpool, targetSpoolId: string | null): Promise<Outcome> {
  if (!targetSpoolId) {
    await createSpoolFromCloud(context, spool);
    return "created";
  }
  if (await restoreArchivedSpool(context, spool, targetSpoolId)) {
    return "restored";
  }
  return (await linkExistingSpool(context, spool, targetSpoolId)) ? "linked" : "invalid";
}

// Die Antwort des Benutzers: eine geloeschte Spule zurueckholen oder eine vorhandene verknuepfen (beides wird serverseitig erneut
// geprueft - Lager, Zustand, noch nicht verknuepft; sonst "invalid", es wird nichts angelegt) oder null = als neue Spule anlegen.
// Die gewaehlte Spule darf in einem mitnutzenden Lager liegen; eine neue entsteht im Lager "destinationId" (ohne Angabe: im abgeglichenen).
async function applyDecision(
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

// Die Antworten auf fruehere Rueckfragen und die Lager, in die neue Spulen gehen koennen.
export interface Answers {
  decisions: ReadonlyMap<string, string | null>;
  destinations: ReadonlyMap<string, string>;
  targets: SyncTargets;
}

// Eine neue Spule, die noch angelegt oder erfragt werden muss; "force": die Antwort passte nicht mehr, also noch einmal fragen.
export interface OpenSpool {
  spool: MappedSpool;
  force: boolean;
}

// Neue Spule: nur mit Status 0 (oder ohne Status) - die Bedeutung anderer Werte ist nicht dokumentiert. Liegt eine Antwort vor, wird sie
// ausgefuehrt. Sonst (oder wenn sie nicht mehr passt) kommt die Spule auf die offene Liste.
export async function answerNewSpool(context: ImportContext, spool: MappedSpool, summary: BambuSyncSummary, answers: Answers, open: OpenSpool[]): Promise<void> {
  if (spool.status !== null && spool.status !== 0) {
    summary.skipped += 1;
    return;
  }
  if (!answers.decisions.has(spool.cloudId)) {
    open.push({ spool, force: false });
    return;
  }
  const decision = answers.decisions.get(spool.cloudId) ?? null;
  const outcome = await applyDecision(context, spool, decision, answers.targets, answers.destinations.get(spool.cloudId));
  if (outcome === "invalid") {
    open.push({ spool, force: true });
    return;
  }
  summary[outcome] += 1;
}

// Erst nach allen Antworten: dann stehen verknuepfte Spulen nicht mehr zur Wahl. Gefragt wird, solange es etwas zu waehlen gibt.
export async function askOrCreate(context: ImportContext, open: OpenSpool[], summary: BambuSyncSummary, targets: SyncTargets, presentCloudIds: string[]): Promise<void> {
  if (open.length === 0) {
    return;
  }
  const known = await loadKnown(context, targets, presentCloudIds);
  for (const { spool, force } of open) {
    const question = questionForNewSpool(context, spool, targets, known, force);
    if (question) {
      summary.pending.push(question);
    } else {
      await createSpoolFromCloud(context, spool);
      summary.created += 1;
    }
  }
}
