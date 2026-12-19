import { MAX_ORDER_IMPORT_LINES } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { splitEntity, decodeEncodedWords, type FoundBodies, collectBodies, bodyLines } from "./orderMailContent.js";

const MAX_MONEY_CENTS = 1_000_000;

const MAX_TITLE_CHARS = 120;

const MAX_VARIANT_CHARS = 200;

export interface ParsedOrderLine {
  // Laufende Nummer in der Bestaetigung (ab 1)
  index: number;
  title: string;
  quantity: number;
  // Variante wie angegeben, z.B. "Zitronengelb (11400) / Nachfuellung"; leer, wenn keine genannt ist
  variant: string;
  // Betrag der Zeile (nach Rabatt) in Cent
  lineTotalCents: number;
  // Ueber der Position steht "Geschenk" (kostenlose Zugabe)
  gift: boolean;
}

export interface ParsedOrder {
  orderNumber: string | null;
  // JJJJ-MM-TT (Datum der Mail in Deutschland)
  orderedAt: string | null;
  shippingCents: number;
  discountCents: number;
  lines: ParsedOrderLine[];
}

// ---------- Positionen ----------

// "PLA Matte x 2" - Name und Menge in einer Zeile
function parseItemHeader(line: string): { title: string; quantity: number } | null {
  const marker = line.lastIndexOf(" x ");
  if (marker <= 0 || marker > MAX_TITLE_CHARS) {
    return null;
  }
  const quantityText = line.slice(marker + 3);
  if (!/^\d{1,3}$/.test(quantityText)) {
    return null;
  }
  const quantity = Number(quantityText);
  return quantity >= 1 ? { title: line.slice(0, marker).trim(), quantity } : null;
}

// "€11.50 EUR" / "-€5,00 EUR" (nur wenn die ganze Zeile ein Betrag ist)
export function parseMoneyLine(line: string): { negative: boolean; cents: number } | null {
  const negative = line.startsWith("-");
  const unsigned = negative ? line.slice(1) : line;
  if (!unsigned.startsWith("€")) {
    return null;
  }
  const amount = unsigned.slice(1).trim().replace(/\s?EUR$/, "");
  const match = /^(\d{1,6})[.,](\d{2})$/.exec(amount);
  if (!match) {
    return null;
  }
  const cents = Number(match[1]) * 100 + Number(match[2]);
  return cents <= MAX_MONEY_CENTS ? { negative, cents } : null;
}

function isTotalsStart(line: string): boolean {
  return /^(zwischensumme|subtotal)\b/i.test(line);
}

function isTotalsEnd(line: string): boolean {
  return /^(gesamtsumme|total|bruttobetrag)\b/i.test(line);
}

interface OpenLine {
  title: string;
  quantity: number;
  gift: boolean;
  variant: string | null;
  total: number | null;
}

function finishLine(open: OpenLine | null, lines: ParsedOrderLine[]): void {
  if (open?.total != null && lines.length < MAX_ORDER_IMPORT_LINES) {
    lines.push({
      index: lines.length + 1,
      title: open.title.slice(0, MAX_TITLE_CHARS),
      quantity: open.quantity,
      variant: (open.variant ?? "").slice(0, MAX_VARIANT_CHARS),
      lineTotalCents: open.total,
      gift: open.gift
    });
  }
}

// Zeile unter einer Position: der erste Betrag ist der bezahlte Zeilenbetrag (ein weiterer ist der durchgestrichene
// Normalpreis), ein Text davor ist die Variante
function addDetail(open: OpenLine, line: string): void {
  if (open.total !== null) {
    return;
  }
  const money = parseMoneyLine(line);
  if (money && !money.negative) {
    open.total = money.cents;
  } else if (!money && open.variant === null) {
    open.variant = line;
  }
}

function readItems(lines: readonly string[]): { items: ParsedOrderLine[]; totalsAt: number } {
  const items: ParsedOrderLine[] = [];
  let open: OpenLine | null = null;
  let totalsAt = lines.length;
  // "Geschenk" steht vor der Position, die es betrifft
  let giftNext = false;
  for (const [position, line] of lines.entries()) {
    if (isTotalsStart(line)) {
      totalsAt = position;
      break;
    }
    if (/^(geschenk|free gift|gift)$/i.test(line)) {
      giftNext = true;
      continue;
    }
    const header = parseMoneyLine(line) ? null : parseItemHeader(line);
    if (header) {
      finishLine(open, items);
      open = { ...header, gift: giftNext, variant: null, total: null };
      giftNext = false;
      continue;
    }
    if (!open) {
      continue;
    }
    addDetail(open, line);
  }
  finishLine(open, items);
  return { items, totalsAt };
}

// Betrag zu einer Beschriftung der Summenzeilen: in derselben Zeile ("Versand ... | €0.00") oder in der naechsten
function moneyAfter(lines: readonly string[], position: number): number {
  for (const candidate of [lines[position + 1], lines[position + 2]]) {
    const money = candidate === undefined ? null : parseMoneyLine(candidate);
    if (money) {
      return money.cents;
    }
  }
  return 0;
}

function readTotals(lines: readonly string[], from: number): { shippingCents: number; discountCents: number } {
  let shippingCents = 0;
  let discountCents = 0;
  for (let position = from; position < lines.length; position += 1) {
    const line = lines[position] ?? "";
    if (isTotalsEnd(line)) {
      break;
    }
    if (/^(versand|shipping)\b/i.test(line)) {
      shippingCents = moneyAfter(lines, position);
    } else if (/^(rabatt|discount|gutschein|coupon|promo)/i.test(line)) {
      discountCents += moneyAfter(lines, position);
    }
  }
  return { shippingCents, discountCents };
}

function readOrderNumber(subject: string, lines: readonly string[]): string | null {
  const pattern = /\b[A-Z]{1,3}\d{9,25}\b/;
  const fromSubject = pattern.exec(subject);
  if (fromSubject) {
    return fromSubject[0];
  }
  for (const line of lines.slice(0, 80)) {
    if (/bestellung|bestellnummer|order/i.test(line)) {
      const found = pattern.exec(line);
      if (found) {
        return found[0];
      }
    }
  }
  return null;
}

// Datum der Mail als JJJJ-MM-TT in deutscher Zeit
function readOrderDate(dateHeader: string | undefined): string | null {
  const time = dateHeader ? Date.parse(dateHeader) : Number.NaN;
  if (Number.isNaN(time)) {
    return null;
  }
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(time));
}

// Zerlegt die Bestellbestaetigung; wirft VALIDATION_ERROR, wenn keine Positionen erkannt werden.
export function parseOrderConfirmation(raw: string): ParsedOrder {
  const found: FoundBodies = { html: null, text: null };
  collectBodies(raw, 0, found, { parts: 0 });
  const entity = splitEntity(raw);
  const lines = bodyLines(found);
  const { items, totalsAt } = readItems(lines);
  if (items.length === 0) {
    throw new AppError("VALIDATION_ERROR", "In dieser Datei wurde keine Bestellbestätigung erkannt. Bitte die E-Mail der Bestellbestätigung (.eml) wählen.");
  }
  const totals = readTotals(lines, totalsAt);
  return {
    orderNumber: readOrderNumber(decodeEncodedWords(entity.headers.get("subject") ?? ""), lines),
    orderedAt: readOrderDate(entity.headers.get("date")),
    ...totals,
    lines: items
  };
}
