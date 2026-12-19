import writeXlsxFile, { type Cell } from "write-excel-file/node";
import type { SpoolWithRelations } from "@filapilot/shared";
import { csvText, estimateRemainingLengthM } from "@filapilot/shared";

type CellValue = string | number | Date | null;

interface ExportColumn {
  header: string;
  width: number;
  // Rohwert (Zahl/Datum bleiben Zahl/Datum - fuer Excel, das damit sortieren/rechnen kann).
  value: (spool: SpoolWithRelations, diameterMm: number | null, densityGCm3: number | null) => CellValue;
}

function remainingLengthM(spool: SpoolWithRelations, diameterMm: number | null, densityGCm3: number | null): number | null {
  const meters = estimateRemainingLengthM(spool.remainingWeightG, densityGCm3, diameterMm ?? undefined);
  return meters === null ? null : Math.round(meters);
}

function refillCell(spool: SpoolWithRelations): CellValue {
  if (spool.openedAt) {
    return null;
  }
  return spool.isRefill ? "ja" : "nein";
}

const COLUMNS: ExportColumn[] = [
  { header: "Hersteller", width: 16, value: (spool) => spool.manufacturerName },
  { header: "Material", width: 16, value: (spool) => spool.materialName },
  { header: "Farbe", width: 14, value: (spool) => spool.colorName },
  { header: "Farbcode", width: 10, value: (spool) => spool.colorHex ?? null },
  { header: "Zweite Farbe", width: 10, value: (spool) => spool.colorHex2 ?? null },
  { header: "Ursprungsgewicht (g)", width: 12, value: (spool) => spool.initialWeightG },
  { header: "Restgewicht (g)", width: 12, value: (spool) => spool.remainingWeightG },
  { header: "Restlänge (m, ungefähr)", width: 14, value: remainingLengthM },
  { header: "Lagerort", width: 14, value: (spool) => spool.location ?? null },
  { header: "Kaufpreis (EUR)", width: 12, value: (spool) => (spool.purchasePriceCents === null ? null : spool.purchasePriceCents / 100) },
  // Nur bei ungeoeffneten Spulen gefuellt (angebrochene Spulen: leer)
  { header: "Nachfüllung", width: 12, value: refillCell },
  { header: "Gekauft am", width: 12, value: (spool) => (spool.purchasedAt ? new Date(spool.purchasedAt) : null) },
  { header: "Hinzugefügt am", width: 14, value: (spool) => new Date(spool.createdAt) },
  { header: "Notiz", width: 24, value: (spool) => spool.note ?? null },
  { header: "Lager", width: 14, value: (spool) => spool.inventoryName ?? null },
  { header: "Archiviert", width: 10, value: (spool) => (spool.archivedAt ? "ja" : "nein") }
];

// Text von Nutzern kann wie eine Formel aussehen ("=...") - csvText entschaerft das und setzt bei Bedarf Anfuehrungszeichen.
// Zahlen und Daten kommen nicht vom Nutzer als Text und bleiben unveraendert.
function toCsvField(value: CellValue): string {
  if (value === null) {
    return "";
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  // Deutsches Dezimaltrennzeichen (Komma), passend zum Semikolon-Trennzeichen der Datei.
  return typeof value === "number" ? String(value).replace(".", ",") : csvText(value);
}

// Semikolon statt Komma: Excel mit deutscher Spracheinstellung oeffnet eine per Doppelklick geladene CSV-Datei
// sonst als eine einzige Spalte (der "Listentrennzeichen"-Systemwert ist unter Windows/Deutsch das Semikolon).
const DELIMITER = ";";

function rowValues(spool: SpoolWithRelations, diameterMm: number | null, densityGCm3: number | null): CellValue[] {
  return COLUMNS.map((column) => column.value(spool, diameterMm, densityGCm3));
}

// Kein CSV-Paket noetig: die Spalten sind fest bekannt und Werte enthalten keine komplexen Strukturen.
export function spoolsToCsv(spools: readonly SpoolWithRelations[], densityByMaterialId: Map<string, number | null>, diameterByMaterialId: Map<string, number | null>): string {
  const header = COLUMNS.map((column) => csvText(column.header)).join(DELIMITER);
  const rows = spools.map((spool) =>
    rowValues(spool, diameterByMaterialId.get(spool.materialId) ?? null, densityByMaterialId.get(spool.materialId) ?? null)
      .map(toCsvField)
      .join(DELIMITER)
  );
  return [header, ...rows].join("\r\n");
}

// Zelltyp ausdruecklich festlegen: Text bleibt Text (nie eine Formel), Zahlen und Daten bleiben Zahl/Datum.
function toXlsxCell(value: CellValue): Cell {
  if (value === null) {
    return null;
  }
  if (value instanceof Date) {
    return { type: Date, value, format: "yyyy-mm-dd" };
  }
  return typeof value === "number" ? { type: Number, value } : { type: String, value };
}

// Echtes .xlsx (kein CSV mit anderer Endung) - damit Excel sortieren/rechnen kann. Baut die Datei im Speicher auf (kein
// Datei-Schreibvorgang im Request-Handler).
export async function spoolsToXlsx(
  spools: readonly SpoolWithRelations[],
  densityByMaterialId: Map<string, number | null>,
  diameterByMaterialId: Map<string, number | null>
): Promise<Buffer> {
  const header: Cell[] = COLUMNS.map((column) => ({ type: String, value: column.header, fontWeight: "bold" }));
  const rows = spools.map((spool) =>
    rowValues(spool, diameterByMaterialId.get(spool.materialId) ?? null, densityByMaterialId.get(spool.materialId) ?? null).map(toXlsxCell)
  );
  return writeXlsxFile([header, ...rows], { sheet: "Spulen", columns: COLUMNS.map((column) => ({ width: column.width })) }).toBuffer();
}
