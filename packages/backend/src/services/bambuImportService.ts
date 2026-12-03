import {
  bambuSpoolSchema,
  importColorName,
  normalizeHexColor,
  type BambuImportInput,
  type BambuImportSummary,
  type BambuPreview,
  type BambuPreviewRow,
  type BambuSpool
} from "@filapilot/shared";
import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/apiResult.js";
import { recordWeightChange } from "./spoolWeightLog.js";
import { prisma } from "../prisma.js";
import { BambuCloudError } from "./bambuCloudClient.js";
import type { ImportSession } from "./bambuImportSessions.js";
import { recordAudit, type AuditActor, type Snapshot } from "./auditService.js";
import { findUnopenedMatch } from "./unopenedSpoolMatch.js";
import { defaultsForNewSpool } from "./spoolDefaults.js";

const DEFAULT_TOTAL_G = 1000;
const DEFAULT_TEMPS = { min: 190, max: 230, bed: 60 } as const;
const UNKNOWN_VENDOR = "Unbekannt";

// So viele Zeichen speichert FilaPilot pro Spulen-Notiz (shared/schemas/spool.ts).
const MAX_NOTE_LENGTH = 500;

export interface MappedSpool {
  cloudId: string;
  vendor: string;
  materialName: string;
  typeName: string;
  colorHex: string | null;
  colorName: string;
  remainingG: number;
  totalG: number;
  status: number | null;
  inPrinter: boolean;
  deviceName: string | null;
  note: string | null;
}

// Uebersetzt Fehler der Cloud in verstaendliche Meldungen - nie mit Text aus der Antwort der Cloud.
function withDetail(message: string, err: BambuCloudError): string {
  if (!err.detail) {
    return message;
  }
  const status = err.detail.status ? `, HTTP ${err.detail.status}` : "";
  return `${message} (Schritt: ${err.detail.step}${status})`;
}

export function toAppError(err: unknown): AppError {
  if (!(err instanceof BambuCloudError)) {
    throw err;
  }
  switch (err.kind) {
    case "credentials":
      return new AppError("VALIDATION_ERROR", withDetail("Die Anmeldung bei Bambu ist fehlgeschlagen. Bitte E-Mail, Passwort bzw. Code prüfen.", err));
    case "unauthorized":
      return new AppError("VALIDATION_ERROR", withDetail("Bambu hat den Zugang abgelehnt (abgelaufen?). Bitte neu anmelden.", err));
    case "blocked":
      return new AppError(
        "UPSTREAM_ERROR",
        withDetail("Bambu blockiert den automatischen Zugriff (Bot-Schutz). Nutze stattdessen den Weg über die JSON-Datei.", err)
      );
    case "network":
      return new AppError("UPSTREAM_ERROR", withDetail("Bambu ist gerade nicht erreichbar. Bitte später erneut versuchen.", err));
    default:
      return new AppError(
        "UPSTREAM_ERROR",
        withDetail("Bambu hat unerwartet geantwortet. Die inoffizielle Schnittstelle hat sich evtl. geändert.", err)
      );
  }
}

// Prueft jede Spule einzeln: kaputte Eintraege werden gezaehlt und uebersprungen, ein ganzes Ergebnis wird nie blind uebernommen.
// Ein Eintrag ganz ohne Materialangabe (weder Name noch Typ) ist ein leerer Platzhalter in Bambu Studio/Cloud, keine
// echte Spule - er wuerde sonst als Material "Filament" im Bestand landen und wird uebersprungen.
export function parseBambuHits(hits: readonly unknown[]): { spools: BambuSpool[]; skipped: number } {
  const spools: BambuSpool[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const hit of hits) {
    const parsed = bambuSpoolSchema.safeParse(hit);
    if (!parsed.success || seen.has(parsed.data.id) || !(clean(parsed.data.filamentName) || clean(parsed.data.filamentType))) {
      skipped += 1;
      continue;
    }
    seen.add(parsed.data.id);
    spools.push(parsed.data);
  }
  return { spools, skipped };
}

function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function mapBambuSpool(spool: BambuSpool): MappedSpool {
  const typeName = clean(spool.filamentType);
  const materialName = clean(spool.filamentName) || typeName || "Filament";
  const total = spool.totalNetWeight && spool.totalNetWeight > 0 ? Math.round(spool.totalNetWeight) : DEFAULT_TOTAL_G;
  const remaining = Math.min(total, Math.max(0, Math.round(spool.netWeight ?? total)));
  const colorHex = normalizeHexColor(spool.color);
  return {
    cloudId: spool.id,
    vendor: clean(spool.filamentVendor) || UNKNOWN_VENDOR,
    materialName,
    typeName: typeName || materialName,
    colorHex,
    colorName: importColorName(colorHex, clean(spool.filamentVendor), materialName),
    remainingG: remaining,
    totalG: total,
    status: spool.status ?? null,
    inPrinter: spool.inPrinter === true,
    deviceName: clean(spool.deviceName) || null,
    note: clean(spool.note).slice(0, MAX_NOTE_LENGTH) || null
  };
}

// Die Notiz aus Bambu fuellt nur ein leeres Notizfeld - eine vorhandene Notiz in FilaPilot wird nie ueberschrieben.
export function noteToAdopt(current: string | null, cloudNote: string | null): string | null {
  return clean(current) ? null : cloudNote;
}

function key(value: string): string {
  return value.trim().toLowerCase();
}

// Ein Protokoll-Eintrag fuer EINE Spule, gesammelt waehrend der Transaktion und erst danach geschrieben (siehe unten) -
// so bleibt "alles in einer Transaktion" auch fuers Protokoll wahr: schlaegt die Transaktion fehl, gibt es keinen verwaisten Eintrag.
export interface SpoolAuditEvent {
  spoolId: string;
  action: "CREATE" | "UPDATE" | "EVENT";
  description: string;
  before?: Snapshot;
  after?: Snapshot;
}

// Gleiche Feldauswahl wie das manuelle Anlegen/Aendern (spoolSnapshot), aus den beim Cloud-Import/-Abgleich bereits
// bekannten Werten - ohne Nachladen der Spule mit allen Relationen.
export function cloudSpoolSnapshot(inventoryName: string, spool: MappedSpool, materialName: string, remainingWeightG: number): Snapshot {
  return {
    inventoryName,
    manufacturerName: spool.vendor,
    materialName,
    colorName: spool.colorName,
    colorHex: spool.colorHex,
    colorHex2: null,
    initialWeightG: spool.totalG,
    remainingWeightG,
    location: spool.inPrinter ? spool.deviceName : null,
    note: spool.note,
    purchasePriceCents: null
  };
}

export async function buildPreview(inventoryId: string, session: ImportSession): Promise<BambuPreview> {
  const spools = session.spools ?? [];
  const [imported, manufacturers, materials] = await Promise.all([
    prisma.spool.findMany({ where: { inventoryId, bambuCloudId: { not: null } }, select: { bambuCloudId: true } }),
    prisma.manufacturer.findMany({ select: { id: true, name: true } }),
    prisma.material.findMany({ select: { id: true, name: true, manufacturerId: true } })
  ]);
  const importedIds = new Set(imported.map((spool) => spool.bambuCloudId));
  const manufacturerByName = new Map(manufacturers.map((manufacturer) => [key(manufacturer.name), manufacturer.id]));

  const rows: BambuPreviewRow[] = await Promise.all(
    spools.map(async (spool) => {
      const mapped = mapBambuSpool(spool);
      const manufacturerId = manufacturerByName.get(key(mapped.vendor)) ?? null;
      const material = materials.find(
        (entry) =>
          key(entry.name) === key(mapped.materialName) &&
          (entry.manufacturerId === null || (manufacturerId !== null && entry.manufacturerId === manufacturerId))
      );
      const alreadyImported = importedIds.has(mapped.cloudId);
      const match =
        !alreadyImported && manufacturerId && material
          ? await findUnopenedMatch(prisma, inventoryId, manufacturerId, material.id, mapped.colorHex)
          : null;
      return {
        cloudId: mapped.cloudId,
        vendor: mapped.vendor,
        materialName: mapped.materialName,
        colorHex: mapped.colorHex,
        colorName: mapped.colorName,
        remainingG: mapped.remainingG,
        totalG: mapped.totalG,
        status: mapped.status,
        inPrinter: mapped.inPrinter,
        deviceName: mapped.deviceName,
        alreadyImported,
        manufacturerExists: manufacturerId !== null,
        materialExists: material !== undefined,
        suggestedMatch: match ? { spoolId: match.id, label: `${mapped.vendor} ${mapped.materialName} ${mapped.colorName}` } : null
      };
    })
  );
  return { rows, skipped: session.skipped };
}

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
  input: BambuImportInput;
  summary: BambuImportSummary;
  manufacturers: Map<string, string>;
  materials: CatalogMaterial[];
  existing: Map<string | null, { id: string; initialWeightG: number; remainingWeightG: number }>;
  auditEvents: SpoolAuditEvent[];
}

export const MATERIAL_SELECT = { id: true, name: true, manufacturerId: true, printTempMinC: true, printTempMaxC: true, bedTempC: true } as const;

// Hersteller und Material nur nachschlagen, nie anlegen (fuer die Rueckfrage beim Abgleich - eine Spule, die noch auf eine Antwort
// wartet, darf keinen Hersteller und kein Material hinterlassen).
export function findManufacturerId(context: ImportContext, spool: MappedSpool): string | undefined {
  return context.manufacturers.get(key(spool.vendor));
}

export function findCatalogMaterial(context: ImportContext, spool: MappedSpool, manufacturerId: string): CatalogMaterial | undefined {
  const wantedName = key(spool.materialName);
  return (
    context.materials.find((entry) => key(entry.name) === wantedName && entry.manufacturerId === manufacturerId) ??
    context.materials.find((entry) => key(entry.name) === wantedName && entry.manufacturerId === null)
  );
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
    if (context.input.updateExisting) {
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
    await linkExistingUnopenedSpool(context, spool, linkTargetId);
    return;
  }
  await createSpoolFromCloud(context, spool);
  context.summary.created += 1;
}

// Verknuepft eine bereits im Bestand liegende, ungeoeffnete Spule mit der Cloud-ID, statt eine neue anzulegen
// (Vorschlag aus buildPreview bzw. bei automatischem Abgleich ein eindeutiger Treffer) - so zaehlt der Bestand
// nicht doppelt. Die Ziel-Spule wird serverseitig erneut geprueft (Lager, ungeoeffnet, noch nicht verknuepft) -
// der Vorschlag aus der Vorschau koennte inzwischen ueberholt sein.
export async function linkExistingUnopenedSpool(context: ImportContext, spool: MappedSpool, targetSpoolId: string): Promise<"created" | "linked"> {
  const target = await context.tx.spool.findUnique({
    where: { id: targetSpoolId },
    select: { id: true, inventoryId: true, openedAt: true, bambuCloudId: true, spoolmanId: true, remainingWeightG: true, initialWeightG: true, note: true }
  });
  if (!target || target.inventoryId !== context.inventoryId || target.openedAt || target.bambuCloudId || target.spoolmanId) {
    await createSpoolFromCloud(context, spool);
    context.summary.created += 1;
    return "created";
  }
  const remaining = Math.min(spool.remainingG, target.initialWeightG);
  const note = noteToAdopt(target.note, spool.note);
  await context.tx.spool.update({
    where: { id: target.id },
    data: { bambuCloudId: spool.cloudId, openedAt: new Date(), remainingWeightG: remaining, ...(note ? { note } : {}) }
  });
  await recordWeightChange(
    { spoolId: target.id, inventoryId: context.inventoryId, before: target.remainingWeightG, after: remaining, source: "CLOUD_IMPORT" },
    context.tx
  );
  context.auditEvents.push({
    spoolId: target.id,
    action: "EVENT",
    description: `${spool.vendor} ${spool.materialName} ${spool.colorName}: mit Bambu-Cloud-Spule verknuepft statt neu angelegt`
  });
  context.summary.linked += 1;
  return "linked";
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
      inventory,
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

  await prisma.$transaction(
    async (tx) => {
      const existing = await tx.spool.findMany({
        where: { inventoryId, bambuCloudId: { in: selected.map((spool) => spool.cloudId) } },
        select: { id: true, bambuCloudId: true, initialWeightG: true, remainingWeightG: true }
      });
      const context = await buildImportContext(tx, {
        inventoryId,
        inventoryName: inventory.name,
        input,
        summary,
        existing: new Map(existing.map((spool) => [spool.bambuCloudId, spool]))
      });
      for (const spool of selected) {
        await importOne(context, spool);
      }
      auditEvents = context.auditEvents;
    },
    { timeout: 60_000 }
  );
  await flushAuditEvents(actor, inventory, auditEvents);
  return summary;
}
