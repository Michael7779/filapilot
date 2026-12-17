import { colorFamilyLabel, colorFamilyOfHex, colorFamilyOfWord, normalizeSearchText } from "./colorFamily.js";
import type { SpoolWithRelations } from "./schemas/spool.js";

// Freitextsuche der Spulenliste: "PLA grau" findet PLA und PLA Matte in allen grauen Farben. Jedes Suchwort muss passen (Reihenfolge egal):
// als Teil von Hersteller, Material, Farbe, Lagerort, Lager oder Notiz, als Farbfamilie (auch englisch, nach dem Farbwert - ein Name ohne
// "grau" zaehlt, wenn die Farbe grau ist) oder, ab fuenf Zeichen, mit einem Tippfehler (ein Buchstabe falsch, fehlend, zu viel oder vertauscht).

const MIN_LENGTH_FOR_TYPO = 5;

// Hoechstens ein Unterschied: ein Zeichen ersetzt, eingefuegt, gestrichen oder zwei benachbarte vertauscht
function nearlyEqual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) {
    return false;
  }
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }
  const restA = a.slice(start);
  const restB = b.slice(start);
  if (restA === restB) {
    return true;
  }
  if (restA.length === restB.length) {
    return restA.slice(1) === restB.slice(1) || (restA[0] === restB[1] && restA[1] === restB[0] && restA.slice(2) === restB.slice(2));
  }
  const [longer, shorter] = restA.length > restB.length ? [restA, restB] : [restB, restA];
  return longer.slice(1) === shorter;
}

function tokensOf(text: string): string[] {
  return [...new Set([...text.split(/\s+/), ...text.split(/[^a-z0-9]+/)].filter(Boolean))];
}

function haystackOf(spool: SpoolWithRelations): string {
  const families = [colorFamilyOfHex(spool.colorHex), colorFamilyOfHex(spool.colorHex2)].flatMap((family) => (family ? [colorFamilyLabel(family)] : []));
  return normalizeSearchText([spool.manufacturerName, spool.materialName, spool.colorName, spool.location ?? "", spool.inventoryName ?? "", spool.note ?? "", ...families].join(" "));
}

function wordMatches(haystack: string, tokens: readonly string[], word: string): boolean {
  const family = colorFamilyOfWord(word);
  const needle = family ? colorFamilyLabel(family) : word;
  if (haystack.includes(needle)) {
    return true;
  }
  return word.length >= MIN_LENGTH_FOR_TYPO && tokens.some((token) => token.length >= MIN_LENGTH_FOR_TYPO - 1 && nearlyEqual(token, word));
}

export function spoolMatchesSearch(spool: SpoolWithRelations, search: string): boolean {
  const words = normalizeSearchText(search).split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return true;
  }
  const haystack = haystackOf(spool);
  const tokens = tokensOf(haystack);
  return words.every((word) => wordMatches(haystack, tokens, word));
}
