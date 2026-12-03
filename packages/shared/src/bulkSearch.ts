import { availableMaterialsFor } from "./availableMaterials.js";
import { MAX_BULK_COUNT_PER_ENTRY } from "./bulkSpoolList.js";
import { getColorPresets } from "./manufacturerColorCatalog.js";
import type { Material } from "./schemas/material.js";

// Schnellsuche im Dialog "Mehrere Spulen": "5 basic weiss" -> 5 x PLA Basic Jade-Weiss. Angeboten werden nur Material-Farb-Paare aus
// den Stammdaten und Farbvorlagen des gewaehlten Herstellers - ein Tippfehler legt so nie eine falsche Spule an.

export interface ColorCandidate {
  materialId: string;
  materialName: string;
  colorName: string;
  colorHex: string;
}

export interface BulkQuery {
  count: number;
  terms: string[];
}

const MAX_RESULTS = 8;
const OWNED_BONUS = 5;

function normalize(text: string): string {
  return text.toLowerCase().replaceAll("ä", "ae").replaceAll("ö", "oe").replaceAll("ü", "ue").replaceAll("ß", "ss");
}

// Fuehrende Anzahl: "5 ...", "5x ...", "5 x ..." oder "5x..." (hoechstens 50, mindestens 1), sonst 1.
export function parseBulkQuery(query: string): BulkQuery {
  const text = normalize(query).trim();
  const match = /^(\d{1,3})(?:\s*[x×](?![a-z])\s*|\s+|[x×])/.exec(text);
  const rest = match ? text.slice(match[0].length) : text;
  const count = match ? Math.min(MAX_BULK_COUNT_PER_ENTRY, Math.max(1, Number(match[1]))) : 1;
  return { count, terms: rest.split(/\s+/).filter(Boolean) };
}

export function buildColorCandidates(materials: Material[], manufacturerId: string, manufacturerName: string | null): ColorCandidate[] {
  if (!manufacturerId) {
    return [];
  }
  return availableMaterialsFor(materials, manufacturerId).flatMap((material) =>
    getColorPresets(manufacturerName, material.name).map((preset) => ({ materialId: material.id, materialName: material.name, colorName: preset.name, colorHex: preset.hex }))
  );
}

// Wie gut ein Suchwort passt: ganzes Wort vor Wortanfang vor Teil eines Bindestrich-Worts vor irgendwo mittendrin.
function termScore(label: string, term: string): number {
  const words = label.split(" ");
  if (words.includes(term)) {
    return 4;
  }
  if (words.some((word) => word.startsWith(term))) {
    return 2;
  }
  return label.split(/[ -]/).some((part) => part.startsWith(term)) ? 1 : 0;
}

// Alle Suchwoerter muessen vorkommen. Beste Treffer zuerst; Materialien, die man schon besitzt, bekommen einen Vorsprung.
export function searchColorCandidates(candidates: readonly ColorCandidate[], terms: readonly string[], ownedMaterialIds: ReadonlySet<string>): ColorCandidate[] {
  if (terms.length === 0) {
    return [];
  }
  const rated = candidates.flatMap((candidate) => {
    const label = normalize(`${candidate.materialName} ${candidate.colorName}`);
    if (!terms.every((term) => label.includes(term))) {
      return [];
    }
    const score = terms.reduce((sum, term) => sum + termScore(label, term), ownedMaterialIds.has(candidate.materialId) ? OWNED_BONUS : 0);
    return [{ candidate, score, label }];
  });
  rated.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, "de", { numeric: true }));
  return rated.slice(0, MAX_RESULTS).map((entry) => entry.candidate);
}
