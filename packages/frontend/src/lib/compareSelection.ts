import { materialTypeOf, type MaterialProfileEntry, type SpoolWithRelations } from "@filapilot/shared";
import { sortAlphabetically } from "./sortAlphabetically.js";

export const COMPARE_SLOTS = 3;
// Wenn es noch keine Spulen gibt, die eine Auswahl nahelegen
const FALLBACK_TYPES = ["PLA", "PETG", "ABS"];

// Je Spalte die gewaehlte Materialart; die erste Spalte ist immer belegt, die anderen koennen leer sein
export type CompareSelection = (string | null)[];

const keyOf = (type: string): string => type.toLowerCase();

// Anzahl nicht archivierter Spulen je Materialart (Schluessel kleingeschrieben)
export function stockCounts(spools: readonly SpoolWithRelations[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const spool of spools) {
    if (!spool.archivedAt) {
      const key = keyOf(materialTypeOf(spool.materialName));
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

export function countOf(counts: ReadonlyMap<string, number>, type: string): number {
  return counts.get(keyOf(type)) ?? 0;
}

function padded(types: readonly (string | null)[]): CompareSelection {
  return Array.from({ length: COMPARE_SLOTS }, (_unused, index) => types[index] ?? null);
}

// Vorgabe: die Arten, von denen die meisten Spulen da sind; fehlende Spalten mit PLA, PETG, ABS und sonst alphabetisch aufgefuellt
export function defaultSelection(entries: readonly MaterialProfileEntry[], counts: ReadonlyMap<string, number>): CompareSelection {
  const chosen: string[] = [];
  const add = (entry: MaterialProfileEntry | undefined): void => {
    if (entry && chosen.length < COMPARE_SLOTS && !chosen.includes(entry.type)) {
      chosen.push(entry.type);
    }
  };
  const stocked = entries.filter((entry) => countOf(counts, entry.type) > 0).sort((a, b) => countOf(counts, b.type) - countOf(counts, a.type) || a.type.localeCompare(b.type, "de"));
  stocked.forEach(add);
  FALLBACK_TYPES.forEach((type) => add(entries.find((entry) => keyOf(entry.type) === keyOf(type))));
  entries.forEach(add);
  return padded(chosen);
}

// Eine gespeicherte oder per Adresse gewuenschte Auswahl pruefen: unbekannte Arten und Doppelte entfallen, die erste Spalte bleibt belegt
export function normalizeSelection(wanted: unknown, entries: readonly MaterialProfileEntry[], counts: ReadonlyMap<string, number>): CompareSelection {
  if (!Array.isArray(wanted)) {
    return defaultSelection(entries, counts);
  }
  const used = new Set<string>();
  const types = wanted.slice(0, COMPARE_SLOTS).map((value: unknown) => {
    const entry = typeof value === "string" ? entries.find((candidate) => keyOf(candidate.type) === keyOf(value)) : undefined;
    if (!entry || used.has(keyOf(entry.type))) {
      return null;
    }
    used.add(keyOf(entry.type));
    return entry.type;
  });
  const first = types.findIndex((type) => type !== null);
  if (first < 0) {
    return defaultSelection(entries, counts);
  }
  if (first > 0) {
    types[0] = types[first] ?? null;
    types[first] = null;
  }
  return padded(types);
}

// Eine Art in die Auswahl setzen; die erste Spalte darf nicht leer werden. Steht die Art schon in einer anderen Spalte, tauschen beide die Plaetze.
export function setSlot(selection: CompareSelection, slot: number, type: string | null): CompareSelection {
  if (slot < 0 || slot >= COMPARE_SLOTS || (slot === 0 && type === null)) {
    return selection;
  }
  const result = [...selection];
  const from = type === null ? -1 : result.findIndex((current) => current !== null && keyOf(current) === keyOf(type));
  if (from >= 0 && from !== slot) {
    result[from] = result[slot] ?? null;
  }
  result[slot] = type;
  const first = result.findIndex((current) => current !== null);
  if (result[0] === null && first > 0) {
    result[0] = result[first] ?? null;
    result[first] = null;
  }
  return result;
}

// Die Arten, die eine Spalte anbieten darf: alle ausser denen in den anderen Spalten, alphabetisch
export function optionsForSlot(slot: number, selection: CompareSelection, entries: readonly MaterialProfileEntry[], locale: string): MaterialProfileEntry[] {
  const others = new Set(selection.filter((type, index): type is string => type !== null && index !== slot).map(keyOf));
  return sortAlphabetically(entries.filter((entry) => !others.has(keyOf(entry.type))), (entry) => entry.type, locale);
}
