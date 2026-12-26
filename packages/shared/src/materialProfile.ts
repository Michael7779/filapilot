import { z } from "zod";
import { materialTypeOf } from "./materialType.js";

// Eigenschaften einer Materialart (PLA, PETG, ...) zum Vergleichen: Bewertungen von 1 (schlecht) bis 5 (sehr gut), Temperaturen, Ja/Nein-Merkmale.
// Die Standardwerte stehen hier im Code (typische Richtwerte, keine Datenblattwerte); in der Datenbank stehen nur die Eintraege, die ein
// Admin geaendert oder zusaetzlich angelegt hat. Die Art eines Materials ergibt sich wie in der Statistik aus seinem Namen (materialTypeOf).

export const PROFILE_RATING_KEYS = ["printability", "strength", "toughness", "heatResistance", "flexibility", "uvResistance"] as const;
export type ProfileRatingKey = (typeof PROFILE_RATING_KEYS)[number];
// Stufen 0 bis 2 (nein/etwas/stark bzw. nein/empfohlen/wichtig)
export const PROFILE_LEVEL_KEYS = ["drying", "odor", "warping"] as const;
export type ProfileLevelKey = (typeof PROFILE_LEVEL_KEYS)[number];

const ratingSchema = z.number().int().min(1).max(5);
const levelSchema = z.number().int().min(0).max(2);

// Buchstaben, Ziffern, Leerzeichen und ein paar Satzzeichen - keine Steuerzeichen, kein Markup
export const materialProfileTypeSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} ()+._/-]*$/u, "Ungültige Materialart");

const valueShape = {
  printability: ratingSchema,
  strength: ratingSchema,
  toughness: ratingSchema,
  heatResistance: ratingSchema,
  // Bis zu dieser Temperatur bleibt ein Teil unter leichter Last formstabil (Richtwert); leer = keine Angabe bzw. der Standard der Art
  heatResistanceC: z.number().int().min(30).max(400).nullable().default(null),
  flexibility: ratingSchema,
  uvResistance: ratingSchema,
  nozzleMinC: z.number().int().min(100).max(450),
  nozzleMaxC: z.number().int().min(100).max(450),
  bedMinC: z.number().int().min(0).max(150),
  bedMaxC: z.number().int().min(0).max(150),
  enclosure: z.boolean(),
  drying: levelSchema,
  abrasive: z.boolean(),
  odor: levelSchema,
  warping: levelSchema,
  useCases: z.string().trim().max(200)
};

type ProfileValues = { nozzleMinC: number; nozzleMaxC: number; bedMinC: number; bedMaxC: number };
const rangesAreOrdered = (values: ProfileValues): boolean => values.nozzleMinC <= values.nozzleMaxC && values.bedMinC <= values.bedMaxC;
const RANGE_MESSAGE = "Der kleinere Wert darf nicht größer als der größere sein.";

export const materialProfileValuesSchema = z.object(valueShape).refine(rangesAreOrdered, RANGE_MESSAGE);
export type MaterialProfileValues = z.infer<typeof materialProfileValuesSchema>;

export const materialProfileSchema = z.object({ type: materialProfileTypeSchema, ...valueShape }).refine(rangesAreOrdered, RANGE_MESSAGE);
export type MaterialProfile = z.infer<typeof materialProfileSchema>;

// Ein Eintrag der Liste: builtIn = es gibt Standardwerte, customized = ein Admin hat sie geaendert (oder die Art selbst angelegt)
export interface MaterialProfileEntry extends MaterialProfile {
  builtIn: boolean;
  customized: boolean;
}

function profile(type: string, ratings: readonly number[], temps: readonly number[], flags: readonly (number | boolean)[], useCases: string): MaterialProfile {
  const [printability = 1, strength = 1, toughness = 1, heatResistance = 1, flexibility = 1, uvResistance = 1] = ratings;
  const [nozzleMinC = 200, nozzleMaxC = 220, bedMinC = 0, bedMaxC = 60, heatResistanceC = null] = temps;
  const [enclosure, drying, abrasive, odor, warping] = flags;
  return {
    type,
    printability,
    strength,
    toughness,
    heatResistance,
    heatResistanceC,
    flexibility,
    uvResistance,
    nozzleMinC,
    nozzleMaxC,
    bedMinC,
    bedMaxC,
    enclosure: enclosure === true,
    drying: Number(drying ?? 0),
    abrasive: abrasive === true,
    odor: Number(odor ?? 0),
    warping: Number(warping ?? 0),
    useCases
  };
}

// Reihenfolge der Bewertungen: Druckbarkeit, Festigkeit, Zaehigkeit, Hitze, Flexibilitaet, UV; Temperaturen: Duese von/bis, Bett von/bis,
// formstabil bis; Merkmale: Gehaeuse, Trocknen, abrasiv, Geruch, Verzug
export const DEFAULT_MATERIAL_PROFILES: readonly MaterialProfile[] = [
  profile("ABS", [3, 3, 4, 4, 1, 2], [240, 270, 90, 110, 87], [true, 1, false, 2, 2], "Gehäuse, Teile in der Wärme, nachbearbeitbar"),
  profile("ASA", [3, 3, 4, 4, 1, 5], [240, 270, 90, 110, 100], [true, 1, false, 2, 2], "Außenbereich, Auto, Garten"),
  profile("HIPS", [3, 2, 3, 3, 1, 2], [230, 250, 90, 110, 85], [true, 1, false, 1, 1], "Stützmaterial für ABS, leichte Modelle"),
  profile("PA (Nylon)", [2, 4, 5, 4, 3, 2], [260, 290, 80, 100, 90], [true, 2, false, 1, 2], "Zahnräder, Lager, Scharniere"),
  profile("PA-CF", [2, 5, 3, 5, 1, 3], [270, 300, 80, 100, 190], [true, 2, true, 1, 1], "Steife Teile, Werkzeug, Halterungen"),
  profile("PC", [2, 5, 4, 5, 1, 3], [260, 290, 100, 120, 112], [true, 2, false, 1, 2], "Belastbare, hitzefeste Teile"),
  profile("PETG", [4, 4, 4, 3, 2, 3], [230, 260, 70, 80, 71], [false, 1, false, 0, 0], "Halterungen, mechanische Teile, draußen"),
  profile("PETG-CF", [3, 5, 3, 3, 1, 3], [240, 270, 70, 80, 75], [false, 1, true, 0, 0], "Steife Teile, Halterungen, Gehäuse"),
  profile("PLA", [5, 3, 2, 1, 1, 2], [190, 220, 35, 60, 57], [false, 0, false, 0, 0], "Modelle, Deko, Prototypen"),
  profile("PLA-CF", [4, 4, 2, 2, 1, 2], [200, 230, 35, 60, 55], [false, 1, true, 0, 0], "Steife, matte Teile, Prototypen"),
  profile("PVA", [2, 1, 1, 1, 1, 1], [190, 210, 45, 60, 60], [false, 2, false, 0, 0], "Wasserlösliches Stützmaterial"),
  profile("TPU", [2, 2, 5, 2, 5, 3], [220, 240, 30, 45, 70], [false, 1, false, 0, 0], "Dichtungen, Hüllen, Dämpfer")
];

const sameType = (a: string, b: string): boolean => a.localeCompare(b, "de", { sensitivity: "base" }) === 0;

// Standardwerte plus die geaenderten/zusaetzlichen Eintraege aus der Datenbank, alphabetisch nach Art. Ein gespeicherter Eintrag ersetzt den Standard.
export function mergeMaterialProfiles(stored: readonly MaterialProfile[]): MaterialProfileEntry[] {
  const entries = new Map<string, MaterialProfileEntry>();
  for (const base of DEFAULT_MATERIAL_PROFILES) {
    entries.set(base.type.toLowerCase(), { ...base, builtIn: true, customized: false });
  }
  for (const row of stored) {
    const key = row.type.toLowerCase();
    const base = entries.get(key);
    // Ohne eigene Temperatur (auch vor 0.80.0 gespeicherte Eintraege) gilt die der Standardart
    const heatResistanceC = row.heatResistanceC ?? base?.heatResistanceC ?? null;
    entries.set(key, { ...row, heatResistanceC, builtIn: base?.builtIn ?? false, customized: true });
  }
  return [...entries.values()].sort((a, b) => a.type.localeCompare(b.type, "de", { sensitivity: "base", numeric: true }));
}

export function findMaterialProfile(entries: readonly MaterialProfileEntry[], type: string): MaterialProfileEntry | undefined {
  return entries.find((entry) => sameType(entry.type, type));
}

// Die Materialarten der vorhandenen Materialnamen, fuer die es noch kein Profil gibt (Auswahl beim Anlegen weiterer Profile)
export function typesWithoutProfile(materialNames: readonly string[], entries: readonly MaterialProfileEntry[]): string[] {
  const types = new Set(materialNames.map((name) => materialTypeOf(name)).filter((type) => materialProfileTypeSchema.safeParse(type).success));
  return [...types].filter((type) => !findMaterialProfile(entries, type)).sort((a, b) => a.localeCompare(b, "de", { sensitivity: "base", numeric: true }));
}

// Welche Spalten einer Bewertungszeile den besten Wert haben - nur wenn die Werte nicht alle gleich sind (sonst gibt es nichts hervorzuheben)
export function bestRatingColumns(values: readonly number[]): boolean[] {
  const best = Math.max(...values);
  const differs = values.some((value) => value !== best);
  return values.map((value) => differs && value === best);
}
