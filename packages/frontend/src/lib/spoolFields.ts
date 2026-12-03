// Kleine Helfer fuer die Felder Lagerort und Kaufdatum.

// Alle schon benutzten Lagerorte, ohne Doppelte, alphabetisch.
export function knownLocations(values: readonly (string | null | undefined)[], locale: string): string[] {
  const unique = new Set(values.map((value) => value?.trim() ?? "").filter(Boolean));
  return [...unique].sort((a, b) => a.localeCompare(b, locale, { sensitivity: "base", numeric: true }));
}

// Datum (vom Server als Text) -> Wert eines Datumsfelds "JJJJ-MM-TT"
export function toDateInput(value: Date | string | null | undefined): string {
  if (!value) {
    return "";
  }
  return (value instanceof Date ? value.toISOString() : value).slice(0, 10);
}

// Heutiges Datum nach der Uhr des Benutzers als "JJJJ-MM-TT"
export function todayInput(now: Date = new Date()): string {
  const two = (part: number): string => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

// Was beim Speichern ans Server geht: unveraendert bleibt der urspruengliche Wert (samt Uhrzeit) erhalten.
export function purchaseDateToSave(input: string, original: Date | null | undefined): Date | null {
  if (original && input === toDateInput(original)) {
    return original;
  }
  return input ? new Date(`${input}T00:00:00.000Z`) : null;
}
