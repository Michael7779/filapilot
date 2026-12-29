import { type BambuImportInput, type BambuImportSummary } from "@filapilot/shared";
import type { Prisma } from "@prisma/client";
import { cloudIdsElsewhere } from "./spoolMoveService.js";
import { oneSpoolLinkAtATime } from "./spoolLinkLock.js";
import { recordWeightChange } from "./spoolWeightLog.js";
import { prisma } from "../prisma.js";
import type { ImportSession } from "./bambuImportSessions.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { defaultsForNewSpool } from "./spoolDefaults.js";
import { type MappedSpool, mapBambuSpool, noteToAdopt, key } from "./bambuSpoolMapping.js";
import { pickMaterial } from "./materialNames.js";
import { type SpoolAuditEvent, cloudSpoolSnapshot } from "./bambuImportPreview.js";

const DEFAULT_TEMPS = { min: 190, max: 230, bed: 60 } as const;

export type Tx = Prisma.TransactionClient;

export interface CatalogMaterial {
  id: string;
  name: string;
  manufacturerId: string | null;
  printTempMinC: number;
  printTempMaxC: number;
  bedTempC: number | null;
}

export interface ImportContext {
  tx: Tx;
  inventoryId: string;
  inventoryName: string;
  // Gesetzt, wenn die Spule in einem anderen Lager als dem abgeglichenen landet: das Lager, dessen Bambu-Konto sie kennt
  accountInventoryId?: string;
  input: BambuImportInput;
  summary: BambuImportSummary;
  manufacturers: Map<string, string>;
  materials: CatalogMaterial[];
  existing: Map<string | null, { id: string; initialWeightG: number; remainingWeightG: number; transferId: string | null }>;
  auditEvents: SpoolAuditEvent[];
}

export const MATERIAL_SELECT = { id: true, name: true, manufacturerId: true, printTempMinC: true, printTempMaxC: true, bedTempC: true } as const;

// Hersteller und Material nur nachschlagen, nie anlegen (fuer die Rueckfrage beim Abgleich - eine Spule, die noch auf eine Antwort
// wartet, darf keinen Hersteller und kein Material hinterlassen).
export function findManufacturerId(context: ImportContext, spool: MappedSpool): string | undefined {
  return context.manufacturers.get(key(spool.vendor));
}

export function findCatalogMaterial(context: ImportContext, spool: MappedSpool, manufacturerId: string): CatalogMaterial | undefined {
  return pickMaterial(context.materials, manufacturerId, spool.materialName);
}

export async function ensureManufacturer(context: ImportContext, spool: MappedSpool): Promise<string> {
  const known = findManufacturerId(context, spool);
  if (known) {
    return known;
  }
  const created = await context.tx.manufacturer.create({ data: { name: spool.vendor } });
  context.manufacturers.set(key(spool.vendor), created.id);
  context.summary.manufacturersCreated += 1;
  return created.id;
}

// Erst ein Produkt des Herstellers, dann ein allgemeines Material gleichen Namens, sonst neu anlegen (Temperaturen vom
// allgemeinen Material gleichen Typs, sonst Standardwerte).
export async function ensureMaterial(context: ImportContext, spool: MappedSpool, manufacturerId: string): Promise<CatalogMaterial> {
  const found = findCatalogMaterial(context, spool, manufacturerId);
  if (found) {
    return found;
  }
  const generic = context.materials.find((entry) => entry.manufacturerId === null && key(entry.name) === key(spool.typeName));
  const created = await context.tx.material.create({
    data: {
      name: spool.materialName,
      manufacturerId,
      printTempMinC: generic?.printTempMinC ?? DEFAULT_TEMPS.min,
      printTempMaxC: generic?.printTempMaxC ?? DEFAULT_TEMPS.max,
      bedTempC: generic ? generic.bedTempC : DEFAULT_TEMPS.bed
    },
    select: MATERIAL_SELECT
  });
  context.materials.push(created);
  context.summary.materialsCreated += 1;
  return created;
}

async function importOne(context: ImportContext, spool: MappedSpool): Promise<void> {
  const already = context.existing.get(spool.cloudId);
  if (already) {
    if (context.input.updateExisting && !already.transferId) {
      const remaining = Math.min(spool.remainingG, already.initialWeightG);
      await context.tx.spool.update({ where: { id: already.id }, data: { remainingWeightG: remaining } });
      await recordWeightChange(
        { spoolId: already.id, inventoryId: context.inventoryId, before: already.remainingWeightG, after: remaining, source: "CLOUD_IMPORT" },
        context.tx
      );
      if (remaining !== already.remainingWeightG) {
        context.auditEvents.push({
          spoolId: already.id,
          action: "UPDATE",
          description: `${spool.vendor} ${spool.materialName} ${spool.colorName}: Restgewicht aus Bambu-Cloud aktualisiert`,
          before: { remainingWeightG: already.remainingWeightG },
          after: { remainingWeightG: remaining }
        });
      }
      context.summary.updated += 1;
    } else {
      context.summary.skipped += 1;
    }
    return;
  }
  const linkTargetId = context.input.linkToSpoolId?.[spool.cloudId];
  if (linkTargetId) {
    // Passt die Wahl nicht mehr, wird nichts angelegt - der Bestand soll nie ungefragt doppelt werden
    if (!(await linkExistingSpool(context, spool, linkTargetId))) {
      context.summary.skipped += 1;
    }
    return;
  }
  await createSpoolFromCloud(context, spool);
  context.summary.created += 1;
}

// Verknuepft eine bereits im Bestand liegende Spule mit der Cloud-ID, statt eine neue anzulegen - so zaehlt der Bestand
// nicht doppelt. Sie darf schon als geoeffnet gelten (z.B. vor dem Abgleich von Hand ins AMS-Fach gelegt). Die Ziel-Spule wird
// serverseitig erneut geprueft (Lager, nicht archiviert, noch nicht verknuepft) - die Auswahl koennte inzwischen ueberholt sein.
export async function linkExistingSpool(context: ImportContext, spool: MappedSpool, targetSpoolId: string): Promise<boolean> {
  const target = await context.tx.spool.findUnique({
    where: { id: targetSpoolId },
    select: {
      id: true,
      inventoryId: true,
      openedAt: true,
      archivedAt: true,
      bambuCloudId: true,
      spoolmanId: true,
      transferId: true,
      remainingWeightG: true,
      initialWeightG: true,
      note: true,
      colorHex: true
    }
  });
  if (!target || target.inventoryId !== context.inventoryId || target.archivedAt || target.transferId || target.bambuCloudId || target.spoolmanId) {
    return false;
  }
  const remaining = Math.min(spool.remainingG, target.initialWeightG);
  const note = noteToAdopt(target.note, spool.note);
  await context.tx.spool.update({
    where: { id: target.id },
    data: {
      bambuCloudId: spool.cloudId,
      openedAt: target.openedAt ?? new Date(),
      remainingWeightG: remaining,
      ...(target.colorHex === null ? { colorHex: spool.colorHex } : {}),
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
    description: `${spool.vendor} ${spool.materialName} ${spool.colorName}: mit Bambu-Cloud-Spule verknüpft statt neu angelegt`
  });
  context.summary.linked += 1;
  return true;
}

// Legt eine Spule aus den Daten der Cloud an (Hersteller und Material werden bei Bedarf angelegt). Eine Spule, die
// der Cloud bekannt ist, gilt als bereits geoeffnet/in Benutzung.
export async function createSpoolFromCloud(context: ImportContext, spool: MappedSpool): Promise<void> {
  const manufacturerId = await ensureManufacturer(context, spool);
  const material = await ensureMaterial(context, spool, manufacturerId);
  const defaults = await defaultsForNewSpool(context.tx, { inventoryId: context.inventoryId, manufacturerId, materialId: material.id });
  // Steckt die Spule im Drucker, ist der Drucker ihr Ort.
  const location = spool.inPrinter ? spool.deviceName : defaults.location;
  const created = await context.tx.spool.create({
    data: {
      materialId: material.id,
      manufacturerId,
      inventoryId: context.inventoryId,
      colorName: spool.colorName,
      colorHex: spool.colorHex,
      initialWeightG: spool.totalG,
      remainingWeightG: spool.remainingG,
      location,
      tareWeightG: defaults.tareWeightG,
      purchasePriceCents: defaults.purchasePriceCents,
      // Die Notiz aus Bambu wird nur beim Anlegen uebernommen; spaetere Aenderungen in Bambu ueberschreiben nie die Notiz in FilaPilot.
      note: spool.note,
      bambuCloudId: spool.cloudId,
      bambuAccountInventoryId: context.accountInventoryId ?? null,
      openedAt: new Date()
    }
  });
  context.auditEvents.push({
    spoolId: created.id,
    action: "CREATE",
    description: `${spool.vendor} ${material.name} ${spool.colorName}`,
    after: { ...cloudSpoolSnapshot(context.inventoryName, spool, material.name, spool.remainingG), ...defaults, location }
  });
}

// Laedt Hersteller und Materialien fuer einen Lauf (Import oder Abgleich).
export async function buildImportContext(
  tx: Tx,
  base: Pick<ImportContext, "inventoryId" | "inventoryName" | "input" | "summary" | "existing">
): Promise<ImportContext> {
  return {
    ...base,
    tx,
    manufacturers: new Map((await tx.manufacturer.findMany({ select: { id: true, name: true } })).map((m) => [key(m.name), m.id])),
    materials: await tx.material.findMany({ select: MATERIAL_SELECT }),
    auditEvents: []
  };
}

// Schreibt die waehrend eines Laufs gesammelten Protokoll-Eintraege - erst NACH erfolgreicher Transaktion, damit ein
// zurueckgerollter Import/Abgleich nie einen Eintrag fuer eine nicht (mehr) existierende Spule hinterlaesst.
export async function flushAuditEvents(actor: AuditActor, inventory: { id: string; name: string }, events: SpoolAuditEvent[]): Promise<void> {
  for (const event of events) {
    await recordAudit({
      actor,
      action: event.action,
      area: "SPOOL",
      entityId: event.spoolId,
      inventory: event.inventory ?? inventory,
      description: event.description,
      before: event.before ?? null,
      after: event.after ?? null
    });
  }
}

// Uebernimmt die gewaehlten Spulen in das Lager - alles in EINER Transaktion (bei einem Fehler bleibt alles unveraendert).
export async function importSelected(
  inventoryId: string,
  session: ImportSession,
  input: BambuImportInput,
  actor: AuditActor,
  inventory: { id: string; name: string }
): Promise<BambuImportSummary> {
  const wanted = new Set(input.cloudIds);
  const selected = (session.spools ?? []).filter((spool) => wanted.has(spool.id)).map((spool) => mapBambuSpool(spool));
  const summary: BambuImportSummary = {
    created: 0,
    updated: 0,
    skipped: input.cloudIds.length - selected.length,
    manufacturersCreated: 0,
    materialsCreated: 0,
    linked: 0
  };
  let auditEvents: SpoolAuditEvent[] = [];

  await oneSpoolLinkAtATime(() => prisma.$transaction(
    async (tx) => {
      const existing = await tx.spool.findMany({
        where: { inventoryId, bambuCloudId: { in: selected.map((spool) => spool.cloudId) } },
        select: { id: true, bambuCloudId: true, initialWeightG: true, remainingWeightG: true, transferId: true }
      });
      const context = await buildImportContext(tx, {
        inventoryId,
        inventoryName: inventory.name,
        input,
        summary,
        existing: new Map(existing.map((spool) => [spool.bambuCloudId, spool]))
      });
      const elsewhere = await cloudIdsElsewhere(tx, inventoryId, selected.map((spool) => spool.cloudId));
      for (const spool of selected) {
        // Fuehrt schon ein anderes Lager (z.B. dorthin verschoben): nicht noch einmal anlegen
        if (!context.existing.has(spool.cloudId) && elsewhere.has(spool.cloudId)) {
          summary.skipped += 1;
          continue;
        }
        await importOne(context, spool);
      }
      auditEvents = context.auditEvents;
    },
    { timeout: 60_000 }
  ));
  await flushAuditEvents(actor, inventory, auditEvents);
  return summary;
}
