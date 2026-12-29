import { clearColorName, isClearColor, nearestColorName, normalizeHexColor, spoolmanSpoolSchema, type SpoolmanSpool } from "@filapilot/shared";

export const DEFAULT_TOTAL_G = 1000;

export const UNKNOWN_VENDOR = "Unbekannt";

export function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function key(value: string): string {
  return value.trim().toLowerCase();
}

export interface MappedSpoolmanSpool {
  spoolmanId: string;
  vendor: string;
  materialName: string;
  colorHex: string | null;
  colorName: string;
  remainingG: number;
  totalG: number;
  tareWeightG: number | null;
  note: string | null;
  archived: boolean;
  location: string | null;
  densityGCm3: number | null;
  diameterMm: number | null;
  printTempC: number | null;
  bedTempC: number | null;
}

// Prueft jeden Eintrag einzeln: ohne erkennbares Filament (Hersteller/Material) ist eine Spule nicht sinnvoll
// zuzuordnen und wird gezaehlt statt uebernommen - wie beim Bambu-Import wird nie blind vom Ergebnis ausgegangen.
export function parseSpoolmanEntries(hits: readonly unknown[]): { spools: SpoolmanSpool[]; skipped: number } {
  const spools: SpoolmanSpool[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const hit of hits) {
    const parsed = spoolmanSpoolSchema.safeParse(hit);
    if (!parsed.success || !parsed.data.filament || seen.has(parsed.data.id)) {
      skipped += 1;
      continue;
    }
    seen.add(parsed.data.id);
    spools.push(parsed.data);
  }
  return { spools, skipped };
}

// Gesamtgewicht: erst von der Spule selbst, sonst vom Filament-Typ, sonst ein Ersatzwert.
export function totalWeightOf(raw: SpoolmanSpool): number {
  if (raw.initial_weight && raw.initial_weight > 0) {
    return Math.round(raw.initial_weight);
  }
  if (raw.filament?.weight && raw.filament.weight > 0) {
    return Math.round(raw.filament.weight);
  }
  return DEFAULT_TOTAL_G;
}

// parseSpoolmanEntries hat bereits sichergestellt, dass "filament" gesetzt ist.
export function mapSpoolmanSpool(raw: SpoolmanSpool): MappedSpoolmanSpool {
  const filament = raw.filament;
  const vendor = clean(filament?.vendor?.name) || UNKNOWN_VENDOR;
  const materialName = clean(filament?.material) || clean(filament?.name) || "Filament";
  const rawHex = filament?.color_hex ? `#${clean(filament.color_hex).replace(/^#/, "")}` : null;
  const colorHex = normalizeHexColor(rawHex);
  const total = totalWeightOf(raw);
  const usedFallback = raw.used_weight ?? null;
  const remainingRaw = raw.remaining_weight ?? (usedFallback !== null ? total - usedFallback : total);
  const remaining = Math.min(total, Math.max(0, Math.round(remainingRaw)));
  const tare = raw.spool_weight ?? filament?.spool_weight ?? null;
  return {
    spoolmanId: raw.id,
    vendor,
    materialName,
    colorHex,
    colorName: isClearColor(rawHex) ? clearColorName(vendor, materialName) : nearestColorName(colorHex),
    remainingG: remaining,
    totalG: total,
    tareWeightG: tare !== null ? Math.max(0, Math.round(tare)) : null,
    note: raw.comment ? clean(raw.comment).slice(0, 500) || null : null,
    archived: raw.archived === true,
    location: raw.location ? clean(raw.location).slice(0, 60) : null,
    densityGCm3: filament?.density ?? null,
    diameterMm: filament?.diameter ?? null,
    printTempC: filament?.settings_extruder_temp ?? null,
    bedTempC: filament?.settings_bed_temp ?? null
  };
}

export function describeSpoolman(spool: MappedSpoolmanSpool, materialName: string): string {
  return `${spool.vendor} ${materialName} ${spool.colorName}`;
}
