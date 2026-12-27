import type { SpoolWithRelations } from "@filapilot/shared";

// Eine Zeile zum Abhaken: eine angebrochene Spule oder alle gleichen ungeoeffneten zusammen.
export interface SheetRow {
  key: string;
  colorName: string;
  colorHex: string | null;
  colorHex2: string | null;
  manufacturerName: string;
  materialName: string;
  opened: boolean;
  count: number;
  remainingWeightG: number;
  isRefill: boolean;
  note: string;
}

export interface SheetGroup {
  key: string;
  // nur in "Alle Lager" gesetzt
  inventoryName: string | null;
  location: string | null;
  // nur bei Spulen ohne Lagerort gesetzt
  materialName: string | null;
  rows: SheetRow[];
}

export interface InventorySheetData {
  groups: SheetGroup[];
  spoolCount: number;
}

function rowKey(spool: SpoolWithRelations): string {
  if (spool.openedAt) {
    return spool.id;
  }
  return [spool.manufacturerId, spool.materialId, spool.colorName.trim().toLowerCase(), spool.colorHex, spool.isRefill].join("|");
}

function toRow(spool: SpoolWithRelations, key: string): SheetRow {
  return {
    key,
    colorName: spool.colorName,
    colorHex: spool.colorHex,
    colorHex2: spool.colorHex2,
    manufacturerName: spool.manufacturerName,
    materialName: spool.materialName,
    opened: Boolean(spool.openedAt),
    count: 0,
    remainingWeightG: spool.remainingWeightG,
    isRefill: spool.isRefill,
    note: ""
  };
}

function addToRow(row: SheetRow, spool: SpoolWithRelations): void {
  row.count += 1;
  const note = spool.note?.trim();
  if (note && !row.note.split(", ").includes(note)) {
    row.note = row.note ? `${row.note}, ${note}` : note;
  }
}

// Sortierfolge wie man am Regal entlanggeht: Lager, Lagerort (ohne Ort dahinter nach Material), darin Material und Farbe -
// angebrochene vor ungeoeffneten, gleiche Farben mit der leersten zuerst. Archivierte Spulen gehoeren nicht auf die Liste.
export function buildInventorySheet(spools: readonly SpoolWithRelations[], isAll: boolean, language: string): InventorySheetData {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  const groups = new Map<string, { group: SheetGroup; rows: Map<string, SheetRow> }>();
  let spoolCount = 0;
  for (const spool of spools) {
    if (spool.archivedAt) {
      continue;
    }
    spoolCount += 1;
    const inventoryName = isAll ? (spool.inventoryName ?? "") : null;
    const location = spool.location?.trim() || null;
    const materialName = location ? null : spool.materialName;
    const groupKey = JSON.stringify([inventoryName, location, materialName]);
    const entry = groups.get(groupKey) ?? { group: { key: groupKey, inventoryName, location, materialName, rows: [] }, rows: new Map<string, SheetRow>() };
    groups.set(groupKey, entry);
    const key = rowKey(spool);
    const row = entry.rows.get(key) ?? toRow(spool, key);
    entry.rows.set(key, row);
    addToRow(row, spool);
  }
  const compareRows = (a: SheetRow, b: SheetRow): number =>
    Number(b.opened) - Number(a.opened) ||
    collator.compare(a.materialName, b.materialName) ||
    collator.compare(a.colorName, b.colorName) ||
    collator.compare(a.manufacturerName, b.manufacturerName) ||
    a.remainingWeightG - b.remainingWeightG;
  const compareGroups = (a: SheetGroup, b: SheetGroup): number =>
    collator.compare(a.inventoryName ?? "", b.inventoryName ?? "") ||
    Number(a.location === null) - Number(b.location === null) ||
    collator.compare(a.location ?? a.materialName ?? "", b.location ?? b.materialName ?? "");
  const sorted = [...groups.values()].map(({ group, rows }) => ({ ...group, rows: [...rows.values()].sort(compareRows) })).sort(compareGroups);
  return { groups: sorted, spoolCount };
}
