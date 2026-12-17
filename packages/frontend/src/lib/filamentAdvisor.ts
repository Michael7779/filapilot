import { PROFILE_RATING_KEYS, type MaterialProfileEntry, type ProfileRatingKey } from "@filapilot/shared";
import { countOf } from "./compareSelection.js";

export const ADVISOR_PURPOSES = ["allround", "decor", "electronics", "flexible", "gears", "heat", "impact", "mechanical", "outdoor", "stiff", "toys"] as const;
export type AdvisorPurpose = (typeof ADVISOR_PURPOSES)[number];

// Antworten des Nutzers: wofuer das Teil gebraucht wird und was sein Drucker/Arbeitsplatz kann
export interface AdvisorAnswers {
  purpose: AdvisorPurpose;
  enclosure: boolean;
  hardenedNozzle: boolean;
  dryer: boolean;
  smellOk: boolean;
}

// Vorsichtige Vorgabe: nichts davon vorauszusetzen, bis der Nutzer es ankreuzt
export const DEFAULT_ANSWERS: AdvisorAnswers = { purpose: "allround", enclosure: false, hardenedNozzle: false, dryer: false, smellOk: false };

// Gewichte je Verwendungszweck: wie wichtig welche Bewertung ist (nicht genannte zaehlen nicht)
const WEIGHTS: Record<AdvisorPurpose, Partial<Record<ProfileRatingKey, number>>> = {
  allround: { printability: 3, strength: 1, toughness: 1 },
  decor: { printability: 3 },
  electronics: { heatResistance: 3, strength: 2, toughness: 1 },
  flexible: { flexibility: 4, toughness: 1 },
  gears: { toughness: 3, strength: 2, flexibility: 1 },
  heat: { heatResistance: 4, strength: 1 },
  impact: { toughness: 4, strength: 1 },
  mechanical: { strength: 3, toughness: 2, heatResistance: 1 },
  outdoor: { uvResistance: 4, toughness: 1, heatResistance: 1, strength: 1 },
  stiff: { strength: 4, heatResistance: 1 },
  toys: { printability: 2, toughness: 2, strength: 1 }
};

// Darunter ist es keine Empfehlung mehr, sondern nur ein aufgefuellter Platz
export const MIN_SCORE = 50;

// Leichte Druckbarkeit zaehlt immer ein wenig mit, auch wenn der Zweck sie nicht nennt
const BASE_PRINTABILITY = 1;

type FlagKey = "enclosure" | "hardenedNozzle" | "dryer" | "smellOk";

export type ExclusionReason = "enclosure" | "abrasive" | "drying" | "odor";

export interface Reason {
  key: ProfileRatingKey;
  value: number;
}

export interface Recommendation {
  entry: MaterialProfileEntry;
  // 0-100
  score: number;
  stock: number;
  reasons: Reason[];
}

export interface Exclusion {
  entry: MaterialProfileEntry;
  reason: ExclusionReason;
}

export interface AdvisorResult {
  top: Recommendation[];
  excluded: Exclusion[];
}

// Was mit der vorhandenen Ausstattung gar nicht geht - nur der erste Grund wird genannt
export function exclusionOf(entry: MaterialProfileEntry, answers: AdvisorAnswers): ExclusionReason | null {
  if (entry.enclosure && !answers.enclosure) {
    return "enclosure";
  }
  if (entry.abrasive && !answers.hardenedNozzle) {
    return "abrasive";
  }
  if (entry.drying === 2 && !answers.dryer) {
    return "drying";
  }
  if (entry.odor === 2 && !answers.smellOk) {
    return "odor";
  }
  return null;
}

function weightsOf(purpose: AdvisorPurpose): Partial<Record<ProfileRatingKey, number>> {
  const weights = WEIGHTS[purpose];
  return { ...weights, printability: (weights.printability ?? 0) + BASE_PRINTABILITY };
}

// Abzuege in Prozentpunkten fuer Eigenheiten, die man mit der Ausstattung zwar loesen kann, die aber trotzdem Muehe machen
function penaltyOf(entry: MaterialProfileEntry, answers: AdvisorAnswers): number {
  let penalty = entry.warping === 2 ? 5 : entry.warping * 2;
  if (entry.drying > 0 && !answers.dryer) {
    penalty += 4;
  }
  if (entry.odor === 1 && !answers.smellOk) {
    penalty += 2;
  }
  return penalty;
}

export function scoreOf(entry: MaterialProfileEntry, answers: AdvisorAnswers): number {
  const weights = weightsOf(answers.purpose);
  let total = 0;
  let best = 0;
  for (const key of PROFILE_RATING_KEYS) {
    const weight = weights[key] ?? 0;
    total += weight * entry[key];
    best += weight * 5;
  }
  const percent = best === 0 ? 0 : (total / best) * 100 - penaltyOf(entry, answers);
  return Math.max(0, Math.min(100, Math.round(percent)));
}

// Die Bewertungen, die fuer den Zweck gelten und besonders gut sind (ab 4 von 5), die gewichtigsten zuerst - als Begruendung
function reasonsOf(entry: MaterialProfileEntry, purpose: AdvisorPurpose): Reason[] {
  const weights = WEIGHTS[purpose];
  return PROFILE_RATING_KEYS.filter((key) => (weights[key] ?? 0) > 0 && entry[key] >= 4)
    .sort((a, b) => (weights[b] ?? 0) * entry[b] - (weights[a] ?? 0) * entry[a])
    .slice(0, 2)
    .map((key) => ({ key, value: entry[key] }));
}

// Die besten passenden Materialarten (ab MIN_SCORE, hoechste Punktzahl, bei Gleichstand die mit mehr Spulen auf Lager) und die, die mit der Ausstattung nicht gehen.
export function advise(entries: readonly MaterialProfileEntry[], answers: AdvisorAnswers, counts: ReadonlyMap<string, number>, limit = 3): AdvisorResult {
  const candidates: Recommendation[] = [];
  const excluded: Exclusion[] = [];
  for (const entry of entries) {
    const reason = exclusionOf(entry, answers);
    if (reason) {
      excluded.push({ entry, reason });
    } else {
      candidates.push({ entry, score: scoreOf(entry, answers), stock: countOf(counts, entry.type), reasons: reasonsOf(entry, answers.purpose) });
    }
  }
  candidates.sort((a, b) => b.score - a.score || b.stock - a.stock || a.entry.type.localeCompare(b.entry.type, "de"));
  excluded.sort((a, b) => a.entry.type.localeCompare(b.entry.type, "de", { sensitivity: "base", numeric: true }));
  return { top: candidates.filter((item) => item.score >= MIN_SCORE).slice(0, limit), excluded };
}

// Die empfohlenen Materialarten in Rangfolge - damit belegt die Vergleichsseite ihre Tabelle, sobald sich eine Antwort aendert
export function adviceTypes(entries: readonly MaterialProfileEntry[], answers: AdvisorAnswers, counts: ReadonlyMap<string, number>): string[] {
  return advise(entries, answers, counts).top.map((item) => item.entry.type);
}

// Gespeicherte Antworten pruefen (Speicher kann veraltet oder manipuliert sein): Unbrauchbares faellt auf die Vorgabe zurueck
export function parseAnswers(value: unknown): AdvisorAnswers {
  if (typeof value !== "object" || value === null) {
    return DEFAULT_ANSWERS;
  }
  const read = (key: string): unknown => Reflect.get(value, key);
  const flag = (key: FlagKey): boolean => {
    const saved = read(key);
    return typeof saved === "boolean" ? saved : DEFAULT_ANSWERS[key];
  };
  const purpose = ADVISOR_PURPOSES.find((candidate) => candidate === read("purpose")) ?? DEFAULT_ANSWERS.purpose;
  return { purpose, enclosure: flag("enclosure"), hardenedNozzle: flag("hardenedNozzle"), dryer: flag("dryer"), smellOk: flag("smellOk") };
}
