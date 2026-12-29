import { bambuSpoolSchema, clearColorName, importColorName, isClearColor, normalizeHexColor, type BambuSpool } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { BambuCloudError } from "./bambuCloudClient.js";
import { catalogMaterialName } from "./materialNames.js";

export const DEFAULT_TOTAL_G = 1000;

export const UNKNOWN_VENDOR = "Unbekannt";

// So viele Zeichen speichert FilaPilot pro Spulen-Notiz (shared/schemas/spool.ts).
export const MAX_NOTE_LENGTH = 500;

export interface MappedSpool {
  cloudId: string;
  vendor: string;
  materialName: string;
  typeName: string;
  colorHex: string | null;
  colorName: string;
  // Nur bei durchsichtigem Filament: was FilaPilot bis 0.85.0 daraus gemacht hat (Deckkraft abgeschnitten).
  formerColor: { colorHex: string; colorName: string } | null;
  remainingG: number;
  totalG: number;
  status: number | null;
  inPrinter: boolean;
  deviceName: string | null;
  note: string | null;
}

// Uebersetzt Fehler der Cloud in verstaendliche Meldungen - nie mit Text aus der Antwort der Cloud.
export function withDetail(message: string, err: BambuCloudError): string {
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

export function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function mapBambuSpool(spool: BambuSpool): MappedSpool {
  const typeName = clean(spool.filamentType);
  const cloudName = clean(spool.filamentName) || typeName || "Filament";
  // Mitgelieferte Materialien heissen immer wie in den Stammdaten (auch fuer Farbnamen und Shop-Zuordnung)
  const materialName = catalogMaterialName(clean(spool.filamentVendor), cloudName) ?? cloudName;
  const total = spool.totalNetWeight && spool.totalNetWeight > 0 ? Math.round(spool.totalNetWeight) : DEFAULT_TOTAL_G;
  const remaining = Math.min(total, Math.max(0, Math.round(spool.netWeight ?? total)));
  const vendor = clean(spool.filamentVendor);
  const colorHex = normalizeHexColor(spool.color);
  const clear = isClearColor(spool.color);
  // Ohne Alpha-Anteil gelesen: genau so wurde durchsichtiges Filament frueher gespeichert
  const opaqueHex = clear ? normalizeHexColor(spool.color?.trim().replace(/^#/, "").slice(0, 6)) : null;
  return {
    cloudId: spool.id,
    vendor: vendor || UNKNOWN_VENDOR,
    materialName,
    typeName: typeName || materialName,
    colorHex,
    colorName: clear ? clearColorName(vendor, materialName) : importColorName(colorHex, vendor, materialName),
    formerColor: opaqueHex ? { colorHex: opaqueHex, colorName: importColorName(opaqueHex, vendor, materialName) } : null,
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

export function key(value: string): string {
  return value.trim().toLowerCase();
}
