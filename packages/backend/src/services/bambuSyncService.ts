import type { BambuSpool, BambuSyncDecisions, BambuSyncSummary } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { buildImportContext, flushAuditEvents, type ImportContext } from "./bambuImportService.js";
import { mapBambuSpool, noteToAdopt, type MappedSpool } from "./bambuSpoolMapping.js";
import { type SpoolAuditEvent } from "./bambuImportPreview.js";
import { answerNewSpool, askOrCreate, type Answers, type OpenSpool } from "./bambuSyncQuestions.js";
import { cloudIdsElsewhere } from "./spoolMoveService.js";
import { oneSpoolLinkAtATime } from "./spoolLinkLock.js";
import { recordWeightChange } from "./spoolWeightLog.js";
import { assertKnownTargets, loadSyncTargets } from "./bambuSyncTargets.js";
import type { AuditActor } from "./auditService.js";

interface LinkedSpool {
  id: string;
  inventoryId: string;
  inventory: { id: string; name: string };
  bambuCloudId: string | null;
  initialWeightG: number;
  remainingWeightG: number;
  archivedAt: Date | null;
  archiveReason: "MANUAL" | "CLOUD_REMOVED" | "TRANSFERRED" | null;
  // Gesetzt, solange die Spule gerade in eine andere Installation verschoben wird
  transferId: string | null;
  colorName: string;
  colorHex: string | null;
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

// Durchsichtiges Filament wurde bis 0.85.0 ohne Deckkraft gespeichert (meist "Schwarz"). Berichtigt wird nur, wenn Farbwert
// und Name noch genau dem damaligen Import entsprechen - eigene Angaben bleiben.
function colorCorrection(existing: LinkedSpool, spool: MappedSpool): { colorHex: string | null; colorName: string } | null {
  const former = spool.formerColor;
  if (!former || existing.colorHex !== former.colorHex || existing.colorName !== former.colorName) {
    return null;
  }
  return { colorHex: spool.colorHex, colorName: spool.colorName };
}

// Ab dieser Menge (und mehr als die Haelfte der aktiven Cloud-Spulen) gilt "fehlt in der Cloud" als verdaechtig.
const SUSPICIOUS_MISSING_COUNT = 5;

async function syncOne(
  context: ImportContext,
  existing: LinkedSpool | undefined,
  spool: MappedSpool,
  summary: BambuSyncSummary,
  answers: Answers,
  open: OpenSpool[]
): Promise<void> {
  if (!existing) {
    await answerNewSpool(context, spool, summary, answers, open);
    return;
  }
  // Von Hand archivierte Spulen bleiben unangetastet.
  // Von Hand archivierte und in eine andere Installation verschobene Spulen holt der Abgleich nie zurueck
  if (existing.transferId || (existing.archivedAt && (existing.archiveReason === "MANUAL" || existing.archiveReason === "TRANSFERRED"))) {
    summary.skipped += 1;
    return;
  }
  const remaining = Math.min(spool.remainingG, existing.initialWeightG);
  const restore = existing.archivedAt !== null;
  const changed = remaining !== existing.remainingWeightG;
  const note = noteToAdopt(existing.note, spool.note);
  const color = colorCorrection(existing, spool);
  if (!changed && !restore && !note && !color) {
    summary.unchanged += 1;
    return;
  }
  await context.tx.spool.update({
    where: { id: existing.id },
    data: {
      remainingWeightG: remaining,
      lastModifiedAt: new Date(),
      ...(restore ? { archivedAt: null, archiveReason: null } : {}),
      ...(note ? { note } : {}),
      ...color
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
  if (color) {
    recordSpoolUpdate(context, existing, "Durchsichtiges Filament berichtigt", {
      before: { colorName: existing.colorName, colorHex: existing.colorHex },
      after: color
    });
  }
  summary.updated += changed || note || color ? 1 : 0;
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
  const active = linked.filter((spool) => !spool.archivedAt && !spool.transferId);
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
// archiviert (und bei Rueckkehr wiederhergestellt). Die Cloud gewinnt bei Spulen aus der Cloud. Solange im Bestand eine
// unbenutzte oder passende Spule liegt, wird keine neue angelegt, sondern als Rueckfrage geliefert (summary.pending);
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

  await oneSpoolLinkAtATime(() => prisma.$transaction(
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
          transferId: true,
          bambuCloudId: true,
          initialWeightG: true,
          remainingWeightG: true,
          archivedAt: true,
          archiveReason: true,
          colorName: true,
          colorHex: true,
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
      const elsewhere = await cloudIdsElsewhere(tx, inventoryId, [...cloudIds]);
      const open: OpenSpool[] = [];
      for (const spool of mapped) {
        const existing = byCloudId.get(spool.cloudId);
        // Fuehrt schon ein anderes Lager (dasselbe Bambu-Konto mehrfach verbunden): nicht noch einmal anlegen
        if (!existing && elsewhere.has(spool.cloudId)) {
          summary.skipped += 1;
          continue;
        }
        await syncOne(context, existing, spool, summary, answers, open);
      }
      await askOrCreate(context, open, summary, targets, [...cloudIds]);
      await archiveMissing(context, linked, cloudIds, summary);
      summary.manufacturersCreated = context.summary.manufacturersCreated;
      summary.materialsCreated = context.summary.materialsCreated;
      auditEvents = context.auditEvents;
    },
    { timeout: 60_000 }
  ));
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
    parts.push(`${summary.pending.length} warten auf Zuordnung zu einer Spule im Bestand`);
  }
  if (summary.archiveBlocked) {
    parts.push("Archivieren übersprungen (ungewöhnlich viele fehlen in der Cloud)");
  }
  return parts.join(", ");
}
