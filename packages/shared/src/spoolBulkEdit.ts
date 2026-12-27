import { MAX_NOTE_LENGTH, type BulkEditChanges, type BulkNoteChange } from "./schemas/spoolBulkEdit.js";

// Die Angaben, die sich in mehreren Spulen auf einmal setzen lassen. Daten kommen am Server als Date, im Browser als Text an.
export interface BulkEditableValues {
  purchasePriceCents: number | null;
  location: string | null;
  tareWeightG: number | null;
  purchasedAt: Date | string | null;
  note: string | null;
}

// Was an EINER Spule wirklich zu schreiben ist; die Notiz ist hier schon das fertige Ergebnis.
export interface BulkEditData {
  purchasePriceCents?: number;
  location?: string;
  tareWeightG?: number;
  purchasedAt?: string;
  note?: string | null;
}

const NOTE_SEPARATOR = "; ";

// Anhaengen haengt denselben Text nie zweimal an.
export function nextNote(current: string | null, change: BulkNoteChange): string | null {
  if (change.mode === "remove") {
    return null;
  }
  if (change.mode === "replace" || !current) {
    return change.text;
  }
  const present = current === change.text || current.split(NOTE_SEPARATOR).includes(change.text);
  return present ? current : `${current}${NOTE_SEPARATOR}${change.text}`;
}

// Wie viele Spulen durch das Anhaengen ueber die Laengengrenze kaemen (dann wird gar nichts geaendert).
export function countNotesTooLong(spools: readonly { note: string | null }[], change: BulkNoteChange): number {
  return spools.filter((spool) => (nextNote(spool.note, change)?.length ?? 0) > MAX_NOTE_LENGTH).length;
}

// `includeTare` ist false, wenn das Lager kein Leergewicht verwendet.
export function hasMissingValues(spool: Pick<BulkEditableValues, "purchasePriceCents" | "location" | "tareWeightG">, includeTare = true): boolean {
  return spool.purchasePriceCents === null || !spool.location || (includeTare && spool.tareWeightG === null);
}

function dayOf(value: Date | string | null): string | null {
  return value ? new Date(value).toISOString().slice(0, 10) : null;
}

// Was sich an einer Spule wirklich aendert: nur genannte Felder, ohne "ueberschreiben" nur dort, wo noch nichts steht, und nie ein
// Feld, das schon genau diesen Wert hat. Server und Oberflaeche (Anzahl in der Rueckfrage) rechnen damit gleich.
export function plannedBulkChanges(spool: BulkEditableValues, changes: BulkEditChanges, overwrite: boolean): BulkEditData {
  const wanted = <T>(current: T | null, next: T | undefined): next is T => next !== undefined && next !== current && (overwrite || current === null || current === "");
  const result: BulkEditData = {};
  if (wanted(spool.purchasePriceCents, changes.purchasePriceCents)) {
    result.purchasePriceCents = changes.purchasePriceCents;
  }
  if (wanted(spool.location, changes.location)) {
    result.location = changes.location;
  }
  if (wanted(spool.tareWeightG, changes.tareWeightG)) {
    result.tareWeightG = changes.tareWeightG;
  }
  if (wanted(dayOf(spool.purchasedAt), changes.purchasedAt)) {
    result.purchasedAt = changes.purchasedAt;
  }
  if (changes.note) {
    const note = nextNote(spool.note, changes.note);
    if (note !== (spool.note || null)) {
      result.note = note;
    }
  }
  return result;
}
