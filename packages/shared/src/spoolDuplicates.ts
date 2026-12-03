// Vorauswahl, welche ungeoeffnete Spule zu einer Cloud-Spule gehoert (Rueckfrage beim Abgleich und "Bestand aufraeumen").
// Mehrere gleiche Rollen (gleicher Farbname) sind austauschbar: dann wird die erste noch freie gewaehlt, jede nur einmal. Passen
// verschieden benannte Farben, wird nichts geraten.

export interface DuplicateOption {
  spoolId: string;
  colorName: string;
  closeColor: boolean;
}

export type Preselection = { kind: "spool"; spoolId: string } | { kind: "unsure" } | { kind: "none" };

export function preselectDuplicates(rows: readonly { key: string; options: readonly DuplicateOption[] }[]): Map<string, Preselection> {
  const taken = new Set<string>();
  const result = new Map<string, Preselection>();
  for (const { key, options } of rows) {
    const close = options.filter((option) => option.closeColor);
    if (new Set(close.map((option) => option.colorName.trim().toLowerCase())).size > 1) {
      result.set(key, { kind: "unsure" });
      continue;
    }
    const free = close.find((option) => !taken.has(option.spoolId));
    if (free) {
      taken.add(free.spoolId);
      result.set(key, { kind: "spool", spoolId: free.spoolId });
    } else {
      result.set(key, { kind: "none" });
    }
  }
  return result;
}
