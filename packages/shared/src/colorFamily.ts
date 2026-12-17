import { normalizeHexColor } from "./colorNames.js";

// Grobe Farbfamilien, damit die Suche "grau" auch Spulen findet, deren Name kein Grau enthaelt (Nardo-Grau, Aschgrau, Anthrazit-Metall ...).
// Die Familie ergibt sich aus dem Farbwert (Farbton, Helligkeit, Saettigung) - bewusst grob, eine Suchhilfe und keine Farbmessung.
export const COLOR_FAMILIES = ["schwarz", "weiss", "grau", "rot", "orange", "gelb", "gruen", "tuerkis", "blau", "lila", "rosa", "braun", "beige"] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];

// Suchwoerter je Familie (kleingeschrieben, ae/oe/ue/ss statt Umlaut und ß), deutsch und englisch
const FAMILY_WORDS: Record<ColorFamily, readonly string[]> = {
  schwarz: ["schwarz", "black"],
  weiss: ["weiss", "white"],
  grau: ["grau", "gray", "grey"],
  rot: ["rot", "red"],
  orange: ["orange"],
  gelb: ["gelb", "yellow"],
  gruen: ["gruen", "green"],
  tuerkis: ["tuerkis", "turquoise", "cyan", "teal"],
  blau: ["blau", "blue"],
  lila: ["lila", "violett", "purple", "violet"],
  rosa: ["rosa", "pink"],
  braun: ["braun", "brown"],
  beige: ["beige"]
};

// Kleingeschrieben, Umlaute und ß ausgeschrieben, uebrige Akzente entfernt: "Grün", "Gruen" und "grun" sind dasselbe Wort
export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export function colorFamilyOfWord(word: string): ColorFamily | null {
  const text = normalizeSearchText(word.trim());
  return COLOR_FAMILIES.find((family) => FAMILY_WORDS[family].includes(text)) ?? null;
}

// Das deutsche Wort der Familie, so wie es in der Suche normalisiert vorkommt
export function colorFamilyLabel(family: ColorFamily): string {
  return FAMILY_WORDS[family][0] ?? family;
}

// Farbton (0-359), Saettigung und Helligkeit (je 0-1) und Farbigkeit (Abstand groesster zu kleinstem Kanal, 0-1)
function hsl(hex: string): { hue: number; saturation: number; lightness: number; chroma: number } {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const lightness = (max + min) / 2;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (chroma > 0) {
    if (max === r) {
      hue = ((g - b) / chroma + 6) % 6;
    } else if (max === g) {
      hue = (b - r) / chroma + 2;
    } else {
      hue = (r - g) / chroma + 4;
    }
  }
  return { hue: hue * 60, saturation, lightness, chroma };
}

// Warme Toene (Orange bis Braun): dunkel = braun, hell und blass = beige, sonst orange
function warmFamily(lightness: number, saturation: number): ColorFamily {
  if (lightness < 0.5) {
    return "braun";
  }
  return lightness > 0.7 && saturation < 0.6 ? "beige" : "orange";
}

export function colorFamilyOfHex(value: string | null | undefined): ColorFamily | null {
  const hex = normalizeHexColor(value);
  if (!hex) {
    return null;
  }
  const { hue, saturation, lightness, chroma } = hsl(hex);
  if (lightness < 0.1) {
    return "schwarz";
  }
  if (chroma < 0.08) {
    return neutralFamily(hue, lightness, chroma);
  }
  if (lightness > 0.93) {
    return "weiss";
  }
  return chromaticFamily(hue, saturation, lightness);
}

// Kaum farbig: weiss, grau oder schwarz - ausser hell mit einem warmen Stich (Knochenweiss), das ist beige
function neutralFamily(hue: number, lightness: number, chroma: number): ColorFamily {
  if (lightness > 0.7 && lightness <= 0.88 && chroma >= 0.05 && hue >= 15 && hue < 70) {
    return "beige";
  }
  if (lightness > 0.88) {
    return "weiss";
  }
  return lightness < 0.12 ? "schwarz" : "grau";
}

function chromaticFamily(hue: number, saturation: number, lightness: number): ColorFamily {
  if (hue >= 345 || hue < 15) {
    return lightness > 0.72 ? "rosa" : "rot";
  }
  if (hue < 46) {
    return warmFamily(lightness, saturation);
  }
  if (hue < 70) {
    return lightness < 0.3 ? "braun" : "gelb";
  }
  if (hue < 165) {
    return "gruen";
  }
  if (hue < 190) {
    return "tuerkis";
  }
  if (hue < 255) {
    return "blau";
  }
  if (hue < 300) {
    return "lila";
  }
  return lightness > 0.55 ? "rosa" : "lila";
}
