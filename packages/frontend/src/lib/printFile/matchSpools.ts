// Ordnet den Filamenten einer Druckdatei Spulen aus dem Bestand zu und prueft, ob das Restgewicht reicht.

import {
  findSameFilamentSpools,
  materialKey,
  materialTypeOf,
  perceivedColorDistance,
  type SpoolWithRelations
} from "@filapilot/shared";
import type { FileFilament, FilePlate } from "./readPrintFile.js";

// Farbabstaende innerhalb derselben Stufe gelten als gleich gut ("Schwarz" und ein fast schwarzer Farbwert)
const COLOR_STEP = 10;

export type FilamentCheck =
  | { status: "unassigned" }
  | { status: "enough"; demandG: number; restG: number; shared: boolean }
  // extraSpools: so viele weitere Spulen desselben Filaments decken die fehlende Menge (0 = auch zusammen nicht)
  | { status: "short"; demandG: number; missingG: number; shared: boolean; extraSpools: number };

const round = (grams: number): number => Math.round(grams * 100) / 100;

export const usableSpools = (spools: readonly SpoolWithRelations[]): SpoolWithRelations[] =>
  spools.filter((spool) => !spool.archivedAt && spool.remainingWeightG > 0);

const sameType = (filament: FileFilament, spool: SpoolWithRelations): boolean =>
  filament.type !== null && materialTypeOf(filament.type).toUpperCase() === materialTypeOf(spool.materialName).toUpperCase();

// Kleiner ist besser, Stelle fuer Stelle: gleiches Produkt, Farbe, genug drauf, schon angebrochen, weniger Rest (aufbrauchen)
function rank(filament: FileFilament, spool: SpoolWithRelations): number[] {
  const product = materialKey(filament.name ?? "").endsWith(materialKey(spool.materialName));
  const color =
    filament.colorHex === null || spool.colorHex === null
      ? Number.MAX_SAFE_INTEGER
      : Math.floor(perceivedColorDistance(filament.colorHex, spool.colorHex) / COLOR_STEP);
  return [product ? 0 : 1, color, spool.remainingWeightG >= filament.grams ? 0 : 1, spool.openedAt ? 0 : 1, spool.remainingWeightG];
}

function compare(a: readonly number[], b: readonly number[]): number {
  const index = a.findIndex((value, position) => value !== b[position]);
  return index === -1 ? 0 : (a[index] ?? 0) - (b[index] ?? 0);
}

// Die Spulen derselben Materialart, die beste zuerst
export function candidateSpools(filament: FileFilament, spools: readonly SpoolWithRelations[]): SpoolWithRelations[] {
  return usableSpools(spools)
    .filter((spool) => sameType(filament, spool))
    .sort((a, b) => compare(rank(filament, a), rank(filament, b)));
}

function extraSpoolsFor(spool: SpoolWithRelations, missingG: number, spools: readonly SpoolWithRelations[], chosen: ReadonlySet<string>): number {
  let covered = 0;
  let count = 0;
  for (const other of findSameFilamentSpools(spool, spools)) {
    if (chosen.has(other.id) || other.remainingWeightG === 0) {
      continue;
    }
    covered += other.remainingWeightG;
    count += 1;
    if (covered >= missingG) {
      return count;
    }
  }
  return 0;
}

// spoolIds[i] = die fuer filaments[i] gewaehlte Spule ("" = keine). Mehrere Filamente aus derselben Spule zaehlen zusammen.
export function checkFilaments(
  filaments: readonly FileFilament[],
  spoolIds: readonly string[],
  spools: readonly SpoolWithRelations[]
): FilamentCheck[] {
  const chosen = new Set(spoolIds);
  return filaments.map((_, index) => {
    const spool = spools.find((entry) => entry.id === spoolIds[index]);
    if (!spool) {
      return { status: "unassigned" };
    }
    const sharing = filaments.filter((__, other) => spoolIds[other] === spool.id);
    const demandG = round(sharing.reduce((sum, entry) => sum + entry.grams, 0));
    const shared = sharing.length > 1;
    if (spool.remainingWeightG >= demandG) {
      return { status: "enough", demandG, restG: round(spool.remainingWeightG - demandG), shared };
    }
    const missingG = round(demandG - spool.remainingWeightG);
    return { status: "short", demandG, missingG, shared, extraSpools: extraSpoolsFor(spool, missingG, spools, chosen) };
  });
}

// plateNumber null = alle Platten zusammen
export function filamentsOfPlates(plates: readonly FilePlate[], plateNumber: number | null): FileFilament[] {
  const bySlot = new Map<number, FileFilament>();
  for (const plate of plates) {
    if (plateNumber !== null && plate.number !== plateNumber) {
      continue;
    }
    for (const filament of plate.filaments) {
      const known = bySlot.get(filament.slot);
      bySlot.set(filament.slot, { ...filament, grams: round((known?.grams ?? 0) + filament.grams) });
    }
  }
  return [...bySlot.values()].sort((a, b) => a.slot - b.slot);
}
