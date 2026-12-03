import type { BulkEditChanges } from "./schemas/spoolBulkEdit.js";

// Die drei Angaben, die sich in mehreren Spulen auf einmal setzen lassen.
export interface BulkEditableValues {
  purchasePriceCents: number | null;
  location: string | null;
  tareWeightG: number | null;
}

// `includeTare` ist false, wenn das Lager kein Leergewicht verwendet.
export function hasMissingValues(spool: BulkEditableValues, includeTare = true): boolean {
  return spool.purchasePriceCents === null || !spool.location || (includeTare && spool.tareWeightG === null);
}

// Was sich an einer Spule wirklich aendert: nur genannte Felder, ohne "ueberschreiben" nur dort, wo noch nichts steht, und nie ein
// Feld, das schon genau diesen Wert hat. Server und Oberflaeche (Anzahl in der Rueckfrage) rechnen damit gleich.
export function plannedBulkChanges(spool: BulkEditableValues, changes: BulkEditChanges, overwrite: boolean): BulkEditChanges {
  const wanted = <T>(current: T | null, next: T | undefined): next is T => next !== undefined && next !== current && (overwrite || current === null || current === "");
  const result: BulkEditChanges = {};
  if (wanted(spool.purchasePriceCents, changes.purchasePriceCents)) {
    result.purchasePriceCents = changes.purchasePriceCents;
  }
  if (wanted(spool.location, changes.location)) {
    result.location = changes.location;
  }
  if (wanted(spool.tareWeightG, changes.tareWeightG)) {
    result.tareWeightG = changes.tareWeightG;
  }
  return result;
}
