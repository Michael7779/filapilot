// Schaetzt aus den Massen eines ungeslicten Modells, wie viel Filament der Druck braucht: eine dichte Huelle (Waende, Deckel,
// Boden) und innen die Fuellung. Stuetzen und Spuelabfall fehlen - deshalb gibt es am Ende nur drei grobe Aussagen.

import type { ModelFile } from "./readModelFile.js";
import type { PrintSettings } from "./modelSettings.js";
import type { MeshMeasure } from "./meshMeter.js";
import type { FileFilament } from "./readPrintFile.js";

export interface EstimateChoice {
  type: string;
  walls: number;
  infillPercent: number;
}

export type Verdict = "clear" | "tight" | "short";

// g/cm3 laut Datenblaettern, falls die Datei keine Dichte nennt
const DENSITIES: Record<string, number> = {
  PLA: 1.24,
  PETG: 1.27,
  ABS: 1.04,
  ASA: 1.07,
  TPU: 1.21,
  PC: 1.2,
  "PA (NYLON)": 1.14,
  PVA: 1.21,
  HIPS: 1.04
};

export const densityOfType = (type: string | null): number =>
  DENSITIES[(type ?? "").replace(/-CF$/i, "").toUpperCase()] ?? 1.24;

export function estimateGrams(measure: MeshMeasure, settings: PrintSettings, density: number): number {
  const shell = Math.min(
    measure.volumeMm3,
    measure.sideAreaMm2 * settings.walls * settings.lineWidthMm + measure.upAreaMm2 * settings.topMm + measure.downAreaMm2 * settings.bottomMm
  );
  return ((shell + settings.infill * (measure.volumeMm3 - shell)) * density) / 1000;
}

const partsOf = (model: ModelFile, plateNumber: number | null): ModelFile["plates"][number]["parts"] =>
  model.plates.filter((plate) => plateNumber === null || plate.number === plateNumber).flatMap((plate) => plate.parts);

// Je Filament die geschaetzten Gramm. choice gilt fuer Dateien ohne eigene Angaben (STL, schlichte 3MF).
export function estimateFilaments(model: ModelFile, plateNumber: number | null, choice: EstimateChoice): FileFilament[] {
  const bySlot = new Map<number, FileFilament>();
  for (const part of partsOf(model, plateNumber)) {
    const own = model.filaments.find((filament) => filament.slot === part.slot);
    const chosen = model.filaments.length === 0;
    const type = chosen ? choice.type : (own?.type ?? null);
    const settings = chosen ? { ...part.settings, walls: choice.walls, infill: choice.infillPercent / 100 } : part.settings;
    const slot = chosen ? 1 : part.slot;
    const grams = estimateGrams(part.measure, settings, own?.density ?? densityOfType(type));
    bySlot.set(slot, {
      slot,
      type,
      name: own?.name ?? null,
      colorHex: own?.colorHex ?? null,
      grams: (bySlot.get(slot)?.grams ?? 0) + grams
    });
  }
  return [...bySlot.values()].sort((a, b) => a.slot - b.slot);
}

// Ab so viel frei haengender Flaeche sind Stuetzen wahrscheinlich
const OVERHANG_MM2 = 150;

export function needsExtraMargin(model: ModelFile, plateNumber: number | null): boolean {
  if (model.source === "3mf" && model.filaments.length > 0 && !model.supports) {
    return false;
  }
  return partsOf(model, plateNumber).some((part) => part.measure.overhangAreaMm2 > OVERHANG_MM2);
}

// "Reicht deutlich" verlangt das Anderthalbfache (mit Stuetzen das Zweieinhalbfache) und einige Gramm Reserve; "reicht
// nicht" erst, wenn weniger als drei Viertel da sind. Dazwischen hilft nur Slicen.
const CLEAR_FACTOR = 1.5;
const SUPPORT_FACTOR = 2.5;
const RESERVE_G = 5;
const SHORT_FACTOR = 0.75;

// Ab diesem Vorrat heisst es "reicht deutlich"
export const clearAmount = (demandG: number, extraMargin: boolean): number =>
  demandG * (extraMargin ? SUPPORT_FACTOR : CLEAR_FACTOR) + RESERVE_G;

export function verdictFor(demandG: number, remainingG: number, extraMargin: boolean): Verdict {
  if (remainingG >= clearAmount(demandG, extraMargin)) {
    return "clear";
  }
  return remainingG < demandG * SHORT_FACTOR ? "short" : "tight";
}
