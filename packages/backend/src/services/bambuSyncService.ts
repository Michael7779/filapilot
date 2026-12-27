import type { BambuSpool, BambuSyncDecisions, BambuSyncSummary } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { buildImportContext, createSpoolFromCloud, flushAuditEvents, type ImportContext } from "./bambuImportService.js";
import { mapBambuSpool, noteToAdopt, type MappedSpool } from "./bambuSpoolMapping.js";
import { type SpoolAuditEvent } from "./bambuImportPreview.js";
import { applyDecision, questionForNewSpool } from "./bambuSyncQuestions.js";
import { recordWeightChange } from "./spoolWeightLog.js";
import { assertKnownTargets, loadSyncTargets, type SyncTargets } from "./bambuSyncTargets.js";
import type { AuditActor } from "./auditService.js";

interface LinkedSpool {
  id: string;
  inventoryId: string;
  inventory: { id: string; name: string };
  bambuCloudId: string | null;
  initialWeightG: number;
  remainingWeightG: number;
  archivedAt: Date | null;
  archiveReason: "MANUAL" | "CLOUD_REMOVED" | null;
  colorName: string;
  note: string | null;
  manufacturer: { name: string };
  material: { name: string };
}

function describeLinked(spool: LinkedSpool): string {
  return `${spool.manufacturer.name} ${spool.material.name} ${spool.colorName}`;
}

// Protokoll-Eintraege zu Spulen eines anderen Lagers gehoeren dorthin.
function auditIn(context: ImportContext, spool: LinkedSpool): Pick<SpoolAuditEvent, "inventory"> {
  return spool.inventoryId === context.inventoryId ? {} : { inventory: spool.inventory };
}

function recordSpoolUpdate(
  context: ImportContext,
  spool: LinkedSpool,
  what: string,
  values: Pick<SpoolAuditEvent, "before" | "after">
): void {
  context.auditEvents.push({
    spoolId: spool.id,
    action: "UPDATE",
    description: `${describeLinked(spool)}: ${what}`,
    ...auditIn(context, spool),
    ...values
  });
}

// Die Antworten auf fruehere Rueckfragen und die Lager, in die neue Spulen gehen koennen.
interface Answers {
  decisions: ReadonlyMap<string, string | null>;
  destinations: ReadonlyMap<string, string>;
  targets: SyncTargets;
}

// Neue Spule: nur mit Status 0 (oder ohne Status) - die Bedeutung anderer Werte ist nicht dokumentiert. Liegen im Bestand ungeoeffnete
// Spulen, die dieselbe sein koennten, oder teilt sich das Lager einen Drucker, wird nachgefragt (Rueckfrage in summary.pending, noch
// nichts angelegt); mit Antwort wird verknuepft oder neu angelegt, sonst gleich neu angelegt.
async function addNewSpool(context: ImportContext, spool: MappedSpool, summary: BambuSyncSummary, answers: Answers): Promise<void> {
  if (spool.status !== null && spool.status !== 0) {
    summary.skipped += 1;
    return;
  }
  if (answers.decisions.has(spool.cloudId)) {
    const decision = answers.decisions.get(spool.cloudId) ?? null;
    const outcome = await applyDecision(context, spool, decision, answers.targets, answers.destinations.get(spool.cloudId));
    summary[outcome] += 1;
    return;
  }
  const question = await questionForNewSpool(context, spool, answers.targets);
  if (question) {
    summary.pending.push(question);
    return;
  }
  await createSpoolFromCloud(context, spool);
  summary.created += 1;
}

// Ab dieser Menge (und mehr als die Haelfte der aktiven Cloud-Spulen) gilt "fehlt in der Cloud" als verdaechtig.
const SUSPICIOUS_MISSING_COUNT = 5;

async function syncOne(
  context: ImportContext,
  existing: LinkedSpool | undefined,
  spool: MappedSpool,
  summary: BambuSyncSummary,
  answers: Answers
): Promise<void> {
  if (!existing) {
    await addNewSpool(context, spool, summary, answers);
    return;
  }
  // Von Hand archivierte Spulen bleiben unangetastet.
  if (existing.archivedAt && existing.archiveReason === "MANUAL") {
    summary.skipped += 1;
    return;
  }
  const remaining = Math.min(spool.remainingG, existing.initialWeightG);
  const restore = existing.archivedAt !== null;
  const changed = remaining !== existing.remainingWeightG;
  const note = noteToAdopt(existing.note, spool.note);
  if (!changed && !restore && !note) {
    summary.unchanged += 1;
    return;
  }
  await context.tx.spool.update({
    where: { id: existing.id },
    data: {
      remainingWeightG: remaining,
      lastModifiedAt: new Date(),
      ...(restore ? { archivedAt: null, archiveReason: null } : {}),
      ...(note ? { note } : {})
    }
  });
  await recordWeightChange(
    { spoolId: existing.id, inventoryId: existing.inventoryId, before: existing.remainingWeightG, after: remaining, source: "CLOUD_SYNC" },
    context.tx
  );
  if (changed) {
    recordSpoolUpdate(context, existing, "Restgewicht aus Bambu-Cloud aktualisiert", {
      before: { remainingWeightG: existing.remainingWeightG },
      after: { remainingWeightG: remaining }
    });
  }
  if (note) {
    recordSpoolUpdate(context, existing, "Notiz aus Bambu-Cloud übernommen", {
      before: { note: existing.note },
      after: { note }
    });
  }
  summary.updated += changed || note ? 1 : 0;
  if (restore) {
    context.auditEvents.push({
      spoolId: existing.id,
      action: "EVENT",
      ...auditIn(context, existing),
      description: `${describeLinked(existing)}: in der Bambu-Cloud wieder vorhanden, wiederhergestellt`
    });
    summary.restored += 1;
  }
}

// In FilaPilot mit Cloud-ID, in der Cloud nicht mehr vorhanden: als erledigt archivieren - ausser die Liste sieht falsch aus.
async function archiveMissing(context: ImportContext, linked: LinkedSpool[], cloudIds: Set<string>, summary: BambuSyncSummary): Promise<void> {
  const active = linked.filter((spool) => !spool.archivedAt);
  const missing = active.filter((spool) => !cloudIds.has(spool.bambuCloudId ?? ""));
  if (missing.length === 0) {
    return;
  }
  if (cloudIds.size === 0 || (missing.length > SUSPICIOUS_MISSING_COUNT && missing.length > active.length / 2)) {
    summary.archiveBlocked = true;
    return;
  }
  await context.tx.spool.updateMany({
    where: { id: { in: missing.map((spool) => spool.id) } },
    data: { archivedAt: new Date(), archiveReason: "CLOUD_REMOVED", lastModifiedAt: new Date() }
  });
  summary.archived = missing.length;
  for (const spool of missing) {
    context.auditEvents.push({
      spoolId: spool.id,
      action: "EVENT",
      ...auditIn(context, spool),
      description: `${describeLinked(spool)}: in der Bambu-Cloud nicht mehr gefunden, archiviert`
    });
  }
}

// Gleicht ein Lager mit der (vollstaendig geladenen) Spulenliste der Cloud ab, ohne Auswahl, in EINER Transaktion:
// bestehende Spulen bekommen das Restgewicht der Cloud (Verlauf wird geschrieben) und, falls ihre Notiz leer ist, die Notiz, neue werden angelegt, in der Cloud entfernte
// archiviert (und bei Rueckkehr wiederhergestellt). Die Cloud gewinnt bei Spulen aus der Cloud. Neue Spulen, die zu einer
// ungeoeffneten Spule im Bestand passen koennten, werden nicht angelegt, sondern als Rueckfrage geliefert (summary.pending);
// "decisions" (Cloud-ID -> Spulen-ID zum Verknuepfen oder null = neu anlegen) beantwortet sie beim naechsten Lauf. Ab 0.81.0 werden
// auch Spulen abgeglichen, die von diesem Lager in ein anderes verschoben wurden; "options" nennt die Lager, in denen der Benutzer
// bearbeiten darf (ohne Angabe: automatischer Lauf), und wohin neue Spulen sollen.
export interface SyncOptions {
  editableIds?: readonly string[];
  targets?: Record<string, string>;
}

export async function syncInventoryFromCloud(
  inventoryId: string,
  cloud: BambuSpool[],
  actor: AuditActor,
  inventory: { id: string; name: string },
  decisions: BambuSyncDecisions = {},
  options: SyncOptions = {}
): Promise<BambuSyncSummary> {
  const mapped = cloud.map((spool) => mapBambuSpool(spool));
  const cloudIds = new Set(mapped.map((spool) => spool.cloudId));
  const summary: BambuSyncSummary = {
    created: 0,
    updated: 0,
    unchanged: 0,
    restored: 0,
    archived: 0,
    skipped: 0,
    archiveBlocked: false,
    manufacturersCreated: 0,
    materialsCreated: 0,
    linked: 0,
    pending: []
  };
  let auditEvents: SpoolAuditEvent[] = [];

  await prisma.$transaction(
    async (tx) => {
      const targets = await loadSyncTargets(tx, inventory, options.editableIds);
      assertKnownTargets(targets, options.targets ?? {});
      const answers: Answers = { decisions: new Map(Object.entries(decisions)), destinations: new Map(Object.entries(options.targets ?? {})), targets };
      const linked = await tx.spool.findMany({
        where: {
          bambuCloudId: { not: null },
          OR: [
            // Hierher verschobene Spulen eines anderen Bambu-Kontos bleiben unberuehrt, ausser dieses Konto kennt sie auch
            { inventoryId, OR: [{ bambuAccountInventoryId: null }, { bambuAccountInventoryId: inventoryId }, { bambuCloudId: { in: [...cloudIds] } }] },
            // Von hier in ein anderes Lager verschoben: dieses Konto kennt sie weiterhin und haelt ihr Restgewicht aktuell
            { bambuAccountInventoryId: inventoryId, inventoryId: { not: inventoryId } }
          ]
        },
        select: {
          id: true,
          inventoryId: true,
          inventory: { select: { id: true, name: true } },
          bambuCloudId: true,
          initialWeightG: true,
          remainingWeightG: true,
          archivedAt: true,
          archiveReason: true,
          colorName: true,
          note: true,
          manufacturer: { select: { name: true } },
          material: { select: { name: true } }
        }
      });
      const byCloudId = new Map(linked.map((spool) => [spool.bambuCloudId, spool]));
      const context = await buildImportContext(tx, {
        inventoryId,
        inventoryName: inventory.name,
        input: { cloudIds: [], updateExisting: true, linkToSpoolId: {} },
        summary: { created: 0, updated: 0, skipped: 0, manufacturersCreated: 0, materialsCreated: 0, linked: 0 },
        existing: new Map()
      });
      for (const spool of mapped) {
        await syncOne(context, byCloudId.get(spool.cloudId), spool, summary, answers);
      }
      await archiveMissing(context, linked, cloudIds, summary);
      summary.manufacturersCreated = context.summary.manufacturersCreated;
      summary.materialsCreated = context.summary.materialsCreated;
      auditEvents = context.auditEvents;
    },
    { timeout: 60_000 }
  );
  await flushAuditEvents(actor, inventory, auditEvents);
  return summary;
}

export function describeSync(summary: BambuSyncSummary): string {
  const parts = [`${summary.created} neu`, `${summary.updated} aktualisiert`, `${summary.archived} archiviert`];
  if (summary.linked > 0) {
    parts.push(`${summary.linked} mit vorhandener ungeöffneter Spule verknüpft`);
  }
  if (summary.restored > 0) {
    parts.push(`${summary.restored} wiederhergestellt`);
  }
  if (summary.pending.length > 0) {
    parts.push(`${summary.pending.length} warten auf Zuordnung zu einer ungeöffneten Spule`);
  }
  if (summary.archiveBlocked) {
    parts.push("Archivieren übersprungen (ungewöhnlich viele fehlen in der Cloud)");
  }
  return parts.join(", ");
}
