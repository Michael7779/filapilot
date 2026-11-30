import { AMS_SLOTS_PER_UNIT, EXTERNAL_AMS_SLOT_INDEX } from "@filapilot/shared";

const DARK_TEXT = "#1A1A1A";
const LIGHT_TEXT = "#FFFFFF";
// Ab dieser Helligkeit braucht ein farbiger Weg auf hellem Grund einen Rand.
const VERY_LIGHT = 220;
// Ab dieser Helligkeit (0-255) ist dunkle Schrift auf der Filamentfarbe besser lesbar.
const LIGHT_BACKGROUND = 150;

// Kuerzel wie in der Bambu-App: Einheit als Buchstabe, Fach als Zahl ("A1" ... "D4"), externe Spule "Ext".
export function amsSlotCode(slotIndex: number): string {
  if (slotIndex === EXTERNAL_AMS_SLOT_INDEX) {
    return "Ext";
  }
  const unit = String.fromCharCode("A".charCodeAt(0) + Math.floor(slotIndex / AMS_SLOTS_PER_UNIT));
  return `${unit}${(slotIndex % AMS_SLOTS_PER_UNIT) + 1}`;
}

// Helligkeit 0-255 einer Farbe "#RRGGBB", sonst null.
function brightnessOf(colorHex: string | null): number | null {
  if (!colorHex || !/^#[0-9a-fA-F]{6}$/.test(colorHex)) {
    return null;
  }
  const [red, green, blue] = [1, 3, 5].map((start) => Number.parseInt(colorHex.slice(start, start + 2), 16));
  return 0.299 * (red ?? 0) + 0.587 * (green ?? 0) + 0.114 * (blue ?? 0);
}

export function isVeryLight(colorHex: string | null): boolean {
  return (brightnessOf(colorHex) ?? 0) >= VERY_LIGHT;
}

// Schriftfarbe zu einer Filamentfarbe "#RRGGBB" (ohne Farbe: dunkel auf neutralem Grund).
export function readableTextColor(colorHex: string | null): string {
  const brightness = brightnessOf(colorHex);
  return brightness === null || brightness >= LIGHT_BACKGROUND ? DARK_TEXT : LIGHT_TEXT;
}
