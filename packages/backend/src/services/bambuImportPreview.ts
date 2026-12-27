import { type BambuPreview, type BambuPreviewRow } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { cloudIdsElsewhere } from "./spoolMoveService.js";
import { loadStock, recognizeSpool, toCandidate, toOption, type StockSpool } from "./spoolRecognition.js";
import type { ImportSession } from "./bambuImportSessions.js";
import { type Snapshot } from "./auditService.js";
import { type MappedSpool, mapBambuSpool, key } from "./bambuSpoolMapping.js";
import { pickMaterial } from "./materialNames.js";

// Ein Protokoll-Eintrag fuer EINE Spule, gesammelt waehrend der Transaktion und erst danach geschrieben (siehe unten) -
// so bleibt "alles in einer Transaktion" auch fuers Protokoll wahr: schlaegt die Transaktion fehl, gibt es keinen verwaisten Eintrag.
export interface SpoolAuditEvent {
  spoolId: string;
  action: "CREATE" | "UPDATE" | "EVENT";
  description: string;
  before?: Snapshot;
  after?: Snapshot;
  // Nur gesetzt, wenn die Spule nicht im abgeglichenen Lager liegt (geteilte Drucker, verschobene Spulen)
  inventory?: { id: string; name: string };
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

// Welche Spulen im Bestand diese Cloud-Spule sein koennten (dieselbe Erkennung wie beim Abgleich).
function choicesFor(stock: readonly StockSpool[], mapped: MappedSpool, manufacturerId: string | null): Pick<BambuPreviewRow, "candidates" | "others"> {
  const seen = { manufacturerId, materialName: mapped.materialName, typeName: mapped.typeName, colorHex: mapped.colorHex, colorName: mapped.colorName };
  const { likely, others } = recognizeSpool(stock, seen);
  return { candidates: likely.map((entry) => toCandidate(entry, seen)), others: others.map((entry) => toOption(entry)) };
}

export async function buildPreview(inventoryId: string, session: ImportSession): Promise<BambuPreview> {
  const spools = session.spools ?? [];
  const [imported, elsewhere, manufacturers, materials, stock] = await Promise.all([
    prisma.spool.findMany({ where: { inventoryId, bambuCloudId: { not: null } }, select: { bambuCloudId: true } }),
    cloudIdsElsewhere(prisma, inventoryId, spools.map((spool) => spool.id)),
    prisma.manufacturer.findMany({ select: { id: true, name: true } }),
    prisma.material.findMany({ select: { id: true, name: true, manufacturerId: true } }),
    loadStock(prisma, [inventoryId])
  ]);
  // In anderen Lagern gefuehrte Spulen zaehlen als vorhanden
  const importedIds = new Set([...imported.map((spool) => spool.bambuCloudId), ...elsewhere]);
  const manufacturerByName = new Map(manufacturers.map((manufacturer) => [key(manufacturer.name), manufacturer.id]));

  const rows: BambuPreviewRow[] = spools.map((spool) => {
      const mapped = mapBambuSpool(spool);
      const manufacturerId = manufacturerByName.get(key(mapped.vendor)) ?? null;
      const material = pickMaterial(materials, manufacturerId, mapped.materialName);
      const alreadyImported = importedIds.has(mapped.cloudId);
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
        ...(alreadyImported ? { candidates: [], others: [] } : choicesFor(stock, mapped, manufacturerId))
      };
  });
  return { rows, skipped: session.skipped };
}
