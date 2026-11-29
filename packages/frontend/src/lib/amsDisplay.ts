import { AMS_SLOTS_PER_UNIT, EXTERNAL_AMS_SLOT_INDEX } from "@filapilot/shared";

const DARK_TEXT = "#1A1A1A";
const LIGHT_TEXT = "#FFFFFF";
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

// Schriftfarbe zu einer Filamentfarbe "#RRGGBB" (ohne Farbe: dunkel auf neutralem Grund).
export function readableTextColor(colorHex: string | null): string {
  if (!colorHex || !/^#[0-9a-fA-F]{6}$/.test(colorHex)) {
    return DARK_TEXT;
  }
  const [red, green, blue] = [1, 3, 5].map((start) => Number.parseInt(colorHex.slice(start, start + 2), 16));
  const brightness = 0.299 * (red ?? 0) + 0.587 * (green ?? 0) + 0.114 * (blue ?? 0);
  return brightness >= LIGHT_BACKGROUND ? DARK_TEXT : LIGHT_TEXT;
}
