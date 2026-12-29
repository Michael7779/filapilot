import type { Prisma } from "@prisma/client";
import { type SpoolmanImportSummary, type SpoolmanSpool } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { flushAuditEvents, MATERIAL_SELECT, type CatalogMaterial, type Tx } from "./bambuImportService.js";
import { type SpoolAuditEvent } from "./bambuImportPreview.js";
import { recordWeightChange } from "./spoolWeightLog.js";
import { findUnopenedMatch } from "./unopenedSpoolMatch.js";
import { pickMaterial } from "./materialNames.js";
import type { AuditActor } from "./auditService.js";
import { key, type MappedSpoolmanSpool, mapSpoolmanSpool, describeSpoolman } from "./spoolmanMapping.js";

const DEFAULT_TEMPS = { min: 190, max: 230, bed: 60 } as const;

interface ExistingSpool {
  id: string;
  spoolmanId: string | null;
  initialWeightG: number;
  remainingWeightG: number;
  // Gesetzt, solange die Spule gerade in eine andere Installation verschoben wird
  transferId: string | null;
}

interface SpoolmanImportContext {
  tx: Tx;
  inventoryId: string;
  inventoryName: string;
  summary: SpoolmanImportSummary;
  auditEvents: SpoolAuditEvent[];
  manufacturers: Map<string, string>;
  materials: CatalogMaterial[];
  existing: Map<string, ExistingSpool>;
}

// Bereits importierte Spule (gleiche Spoolman-ID): nur das Restgewicht wird uebernommen, wie beim Bambu-Abgleich.
async function updateExistingSpoolmanSpool(context: SpoolmanImportContext, already: ExistingSpool, spool: MappedSpoolmanSpool): Promise<void> {
  const remaining = Math.min(spool.remainingG, already.initialWeightG);
  if (already.transferId || remaining === already.remainingWeightG) {
    context.summary.skipped += 1;
    return;
  }
  await context.tx.spool.update({ where: { id: already.id }, data: { remainingWeightG: remaining } });
  await recordWeightChange(
    { spoolId: already.id, inventoryId: context.inventoryId, before: already.remainingWeightG, after: remaining, source: "SPOOLMAN_IMPORT" },
    context.tx
  );
  context.auditEvents.push({
    spoolId: already.id,
    action: "UPDATE",
    description: "Restgewicht aus Spoolman aktualisiert",
    before: { remainingWeightG: already.remainingWeightG },
    after: { remainingWeightG: remaining }
  });
  context.summary.updated += 1;
}

async function ensureSpoolmanManufacturer(context: SpoolmanImportContext, spool: MappedSpoolmanSpool): Promise<string> {
  const known = context.manufacturers.get(key(spool.vendor));
  if (known) {
    return known;
  }
  const created = await context.tx.manufacturer.create({ data: { name: spool.vendor } });
  context.manufacturers.set(key(spool.vendor), created.id);
  context.summary.manufacturersCreated += 1;
  return created.id;
}

async function ensureSpoolmanMaterial(context: SpoolmanImportContext, spool: MappedSpoolmanSpool, manufacturerId: string): Promise<CatalogMaterial> {
  const found = pickMaterial(context.materials, manufacturerId, spool.materialName);
  if (found) {
    return found;
  }
  const bedTemp = spool.bedTempC !== null ? Math.round(spool.bedTempC) : DEFAULT_TEMPS.bed;
  const printTemp = spool.printTempC !== null ? Math.round(spool.printTempC) : null;
  const created = await context.tx.material.create({
    data: {
      name: spool.materialName,
      manufacturerId,
      printTempMinC: printTemp ?? DEFAULT_TEMPS.min,
      printTempMaxC: printTemp ?? DEFAULT_TEMPS.max,
      bedTempC: bedTemp,
      densityGCm3: spool.densityGCm3,
      filamentDiameterMm: spool.diameterMm ?? 1.75
    },
    select: MATERIAL_SELECT
  });
  context.materials.push(created);
  context.summary.materialsCreated += 1;
  return created;
}

// Statt neu anzulegen: eine bereits vorhandene, eindeutig passende ungeoeffnete Spule mit der Spoolman-ID
// verknuepfen (kein Benutzer da, um nachzufragen - Import laeuft ohne Auswahl, siehe importSpoolmanEntries).
async function linkExistingUnopenedSpoolmanSpool(
  context: SpoolmanImportContext,
  spool: MappedSpoolmanSpool,
  targetSpoolId: string,
  materialName: string
): Promise<void> {
  const target = await context.tx.spool.findUnique({
    where: { id: targetSpoolId },
    select: { id: true, remainingWeightG: true, initialWeightG: true, transferId: true }
  });
  if (!target || target.transferId) {
    return createSpoolmanSpool(context, spool);
  }
  const remaining = Math.min(spool.remainingG, target.initialWeightG);
  await context.tx.spool.update({
    where: { id: target.id },
    data: { spoolmanId: spool.spoolmanId, openedAt: new Date(), remainingWeightG: remaining }
  });
  await recordWeightChange(
    { spoolId: target.id, inventoryId: context.inventoryId, before: target.remainingWeightG, after: remaining, source: "SPOOLMAN_IMPORT" },
    context.tx
  );
  context.auditEvents.push({
    spoolId: target.id,
    action: "EVENT",
    description: `${describeSpoolman(spool, materialName)}: mit Spoolman-Spule verknüpft statt neu angelegt`
  });
  context.summary.linked += 1;
}

// Neue Spule aus Spoolman-Daten anlegen (Hersteller/Material bei Bedarf mit anlegen). Eine Spule, die Spoolman
// bekannt ist, gilt als bereits geoeffnet/in Benutzung.
async function createSpoolmanSpool(context: SpoolmanImportContext, spool: MappedSpoolmanSpool): Promise<void> {
  const manufacturerId = await ensureSpoolmanManufacturer(context, spool);
  const material = await ensureSpoolmanMaterial(context, spool, manufacturerId);
  // Eine in Spoolman archivierte Spule ist verbraucht - sie darf nie mit einer ungeoeffneten Spule des Bestands verknuepft werden.
  const match = spool.archived
    ? null
    : await findUnopenedMatch(
        context.tx,
        context.inventoryId,
        manufacturerId,
        material.id,
        spool.colorHex
      );
  if (match) {
    return linkExistingUnopenedSpoolmanSpool(context, spool, match.id, material.name);
  }
  const created = await context.tx.spool.create({
    data: {
      materialId: material.id,
      manufacturerId,
      inventoryId: context.inventoryId,
      colorName: spool.colorName,
      colorHex: spool.colorHex,
      initialWeightG: spool.totalG,
      remainingWeightG: spool.remainingG,
      tareWeightG: spool.tareWeightG,
      note: spool.note,
      location: spool.location,
      spoolmanId: spool.spoolmanId,
      openedAt: new Date(),
      ...(spool.archived ? { archivedAt: new Date(), archiveReason: "MANUAL" as const } : {})
    }
  });
  context.auditEvents.push({
    spoolId: created.id,
    action: "CREATE",
    description: describeSpoolman(spool, material.name),
    after: {
      inventoryName: context.inventoryName,
      manufacturerName: spool.vendor,
      materialName: material.name,
      colorName: spool.colorName,
      colorHex: spool.colorHex,
      colorHex2: null,
      initialWeightG: spool.totalG,
      remainingWeightG: spool.remainingG,
      tareWeightG: spool.tareWeightG,
      location: spool.location,
      note: spool.note,
      purchasePriceCents: null
    }
  });
  context.summary.created += 1;
}

async function importOneSpoolmanSpool(context: SpoolmanImportContext, spool: MappedSpoolmanSpool): Promise<void> {
  const already = context.existing.get(spool.spoolmanId);
  if (already) {
    await updateExistingSpoolmanSpool(context, already, spool);
    return;
  }
  await createSpoolmanSpool(context, spool);
}

// Uebernimmt alle uebergebenen Spulen (schon bekannte werden aktualisiert, neue angelegt) - anders als beim
// Bambu-Import gibt es keine Auswahl, da eine Spoolman-Datei bereits der eigene, kuratierte Bestand ist.
// Alles in EINER Transaktion (bei einem Fehler bleibt alles unveraendert); das Protokoll wird erst danach geschrieben.
export async function importSpoolmanEntries(
  inventoryId: string,
  entries: SpoolmanSpool[],
  actor: AuditActor,
  inventory: { id: string; name: string }
): Promise<SpoolmanImportSummary> {
  const mapped = entries.map(mapSpoolmanSpool);
  const summary: SpoolmanImportSummary = { created: 0, updated: 0, skipped: 0, manufacturersCreated: 0, materialsCreated: 0, linked: 0 };
  let auditEvents: SpoolAuditEvent[] = [];

  await prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      const existingRows = await tx.spool.findMany({
        where: { inventoryId, spoolmanId: { in: mapped.map((spool) => spool.spoolmanId) } },
        select: { id: true, spoolmanId: true, initialWeightG: true, remainingWeightG: true, transferId: true }
      });
      const context: SpoolmanImportContext = {
        tx,
        inventoryId,
        inventoryName: inventory.name,
        summary,
        auditEvents: [],
        manufacturers: new Map((await tx.manufacturer.findMany({ select: { id: true, name: true } })).map((m) => [key(m.name), m.id])),
        materials: await tx.material.findMany({ select: MATERIAL_SELECT }),
        existing: new Map(existingRows.filter((row) => row.spoolmanId !== null).map((row) => [row.spoolmanId as string, row]))
      };
      for (const spool of mapped) {
        await importOneSpoolmanSpool(context, spool);
      }
      auditEvents = context.auditEvents;
    },
    { timeout: 60_000 }
  );
  await flushAuditEvents(actor, inventory, auditEvents);
  return summary;
}
