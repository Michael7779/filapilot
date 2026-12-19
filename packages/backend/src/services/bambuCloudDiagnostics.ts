import { normalizeHexColor } from "@filapilot/shared";

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export const MAX_UNREADABLE_COLORS = 20;

// Eine Spule, deren Farbe FilaPilot nicht als #RRGGBB lesen konnte (sie bekommt dann den Farbnamen "Unbekannt").
export interface UnreadableColor {
  id: string;
  name: string | null;
  color: string | null;
}

// Werte der Cloud kommen von aussen: nur Buchstaben, Ziffern und wenige Zeichen bleiben, alles andere (Zeilenumbruch,
// Steuerzeichen) wird zu "?", und die Laenge ist begrenzt - so kann ein Wert das Protokoll nie verfaelschen.
export function protocolText(value: string, maxLength: number): string {
  return value.replace(/[^\p{L}\p{N} #._+-]/gu, "?").slice(0, maxLength);
}

export function unreadableColorOf(record: Record<string, unknown>): UnreadableColor | null {
  const raw = record.color;
  if (typeof raw === "string" && normalizeHexColor(raw) !== null) {
    return null;
  }
  const idValue = record.id;
  const rawName = typeof record.filamentName === "string" ? record.filamentName.trim() : "";
  let color: string | null = null;
  if (typeof raw === "string") {
    color = protocolText(raw, 20);
  } else if (raw !== null && raw !== undefined) {
    color = `(${typeof raw})`;
  }
  return {
    id: protocolText(typeof idValue === "string" || typeof idValue === "number" ? String(idValue) : "", 64),
    name: rawName === "" ? null : protocolText(rawName, 60),
    color
  };
}

// Welche Felder die (inoffizielle, undokumentierte) Spulenliste wirklich liefert, und welche Notiz-artigen davon Text enthalten -
// nur die Namen, nie Werte. Hilft herauszufinden, unter welchem Namen z.B. die Notiz kommt. Nur schlichte Feldnamen werden genannt.
// Einzige Ausnahme: bei Spulen ohne lesbare Farbe (hoechstens 20) stehen Kennung, Name und der Rohwert der Farbe dabei - eine
// Farbangabe ist kein Geheimnis, und ohne sie laesst sich nicht klaeren, warum die Cloud-Farbe nicht ankommt.
export function describeHitFields(hits: readonly unknown[]): {
  fields: string[];
  noteLikeWithText: string[];
  unreadableColors: UnreadableColor[];
} {
  const fields = new Set<string>();
  const noteLikeWithText = new Set<string>();
  const unreadableColors: UnreadableColor[] = [];
  for (const hit of hits) {
    const record = asRecord(hit);
    for (const [name, value] of Object.entries(record)) {
      if (!/^\w{1,40}$/.test(name)) {
        continue;
      }
      fields.add(name);
      if (/note|remark|comment|memo|desc/i.test(name) && typeof value === "string" && value.trim() !== "") {
        noteLikeWithText.add(name);
      }
    }
    const unreadable = Object.keys(record).length > 0 ? unreadableColorOf(record) : null;
    if (unreadable && unreadableColors.length < MAX_UNREADABLE_COLORS) {
      unreadableColors.push(unreadable);
    }
  }
  const sorted = (names: Set<string>): string[] => [...names].sort((a, b) => a.localeCompare(b)).slice(0, 60);
  return { fields: sorted(fields), noteLikeWithText: sorted(noteLikeWithText), unreadableColors };
}
