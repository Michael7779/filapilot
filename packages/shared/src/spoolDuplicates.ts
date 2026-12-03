// Vorauswahl, welche ungeoeffnete Spule zu einer Cloud-Spule gehoert (Rueckfrage beim Abgleich und "Bestand aufraeumen").
// Mehrere gleiche Rollen (gleicher Farbname) sind austauschbar: dann wird die erste noch freie gewaehlt, jede nur einmal. Passen
// verschieden benannte Farben, wird nichts geraten.

import type { CleanupCandidate, CleanupRow } from "./schemas/spoolCleanup.js";

export interface DuplicateOption {
  spoolId: string;
  colorName: string;
  closeColor: boolean;
}

export type Preselection = { kind: "spool"; spoolId: string } | { kind: "unsure" } | { kind: "none" };

// Eine ungeoeffnete Spule kann nur dann die Rolle hinter einer Cloud-Spule sein, wenn sie schon da war (Kaufdatum, sonst Tag des
// Anlegens), bevor die Cloud-Spule auftauchte. Verglichen wird der Kalendertag.
export function wasInStockBefore(candidate: Pick<CleanupCandidate, "purchasedAt" | "createdAt">, cloud: { createdAt: string }): boolean {
  return (candidate.purchasedAt ?? candidate.createdAt).slice(0, 10) <= cloud.createdAt.slice(0, 10);
}

const fillOf = (row: CleanupRow): number => row.cloud.remainingWeightG / Math.max(row.cloud.initialWeightG, 1);

// Vorauswahl in "Bestand aufraeumen": nur zeitlich moegliche Spulen, und zuerst die vollsten Cloud-Spulen (die am ehesten gerade erst
// aus dem Bestand genommen wurden). Liefert Cloud-Spulen-ID -> ungeoeffnete Spule.
export function preselectCleanup(rows: readonly CleanupRow[]): Record<string, string> {
  const ordered = [...rows].sort((a, b) => fillOf(b) - fillOf(a));
  const preselected = preselectDuplicates(
    ordered.map((row) => ({ key: row.cloud.spoolId, options: row.candidates.filter((candidate) => wasInStockBefore(candidate, row.cloud)) }))
  );
  return Object.fromEntries([...preselected].flatMap(([key, choice]) => (choice.kind === "spool" ? [[key, choice.spoolId]] : [])));
}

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
