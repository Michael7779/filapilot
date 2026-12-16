import { MAX_ORDER_IMPORT_LINES } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";

// Liest eine Bestellbestaetigung des Bambu-Lab-Shops (.eml) und gibt NUR zurueck, was die Bestellliste braucht: Bestellnummer,
// Datum, die Positionen (Name, Menge, Variante, Zeilenbetrag) sowie Versand und Rabatt. Name, Adresse und alles andere aus der
// Mail werden nie gelesen oder weitergegeben (Datenschutz). Die Mail ist fremder Inhalt: sie wird nur als Text zerlegt (kein HTML
// wird ausgefuehrt oder weitergereicht), alle Teile haben Laengengrenzen.
//
// Threat-Model: Eine praeparierte Mail koennte das Programm mit riesigen/verschachtelten Teilen ausbremsen oder Phantom-Positionen,
// absurde Preise oder Zeichen einschleusen, die spaeter in der Wunschliste erscheinen. Gegenmassnahmen: Gesamtgroesse und Tiefe/Anzahl
// der MIME-Teile begrenzt, kein Regex mit verschachtelten Wiederholungen, Positionen ausschliesslich im bekannten Muster
// "Name x Menge" + Variante + Betrag, Mengen 1..999, Betraege hoechstens 10.000 EUR, Texte gekuerzt; jede Position wird danach
// ohnehin gegen die Stammdaten geprueft (unbekanntes Material wird ignoriert, nicht angelegt).

const MAX_PARTS = 40;
const MAX_DEPTH = 6;
const MAX_LINES = 4_000;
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

// ---------- MIME ----------

interface MimeEntity {
  headers: Map<string, string>;
  body: string;
}

function splitEntity(raw: string): MimeEntity {
  const text = raw.replace(/\r\n/g, "\n");
  const blank = text.indexOf("\n\n");
  const headText = blank >= 0 ? text.slice(0, blank) : text;
  const body = blank >= 0 ? text.slice(blank + 2) : "";
  const headers = new Map<string, string>();
  let lastName = "";
  for (const line of headText.split("\n")) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && lastName !== "") {
      headers.set(lastName, `${headers.get(lastName) ?? ""} ${line.trim()}`);
      continue;
    }
    const colon = line.indexOf(":");
    if (colon > 0) {
      lastName = line.slice(0, colon).trim().toLowerCase();
      if (!headers.has(lastName)) {
        headers.set(lastName, line.slice(colon + 1).trim());
      }
    }
  }
  return { headers, body };
}

function headerParam(value: string, name: string): string | null {
  for (const part of value.split(";").slice(1)) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim().toLowerCase() === name) {
      return part.slice(eq + 1).trim().replace(/^"|"$/g, "");
    }
  }
  return null;
}

function decodeBytes(bytes: Uint8Array, charset: string | null): string {
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function isHex(text: string): boolean {
  return text.length === 2 && /^[0-9a-fA-F]{2}$/.test(text);
}

function quotedPrintableBytes(text: string, underscoreIsSpace = false): Uint8Array {
  const joined = underscoreIsSpace ? text : text.replaceAll("=\n", "");
  const bytes: number[] = [];
  for (let i = 0; i < joined.length; i += 1) {
    const ch = joined.charAt(i);
    if (ch === "=" && isHex(joined.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(joined.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (underscoreIsSpace && ch === "_") {
      bytes.push(32);
    } else {
      bytes.push(...new TextEncoder().encode(ch));
    }
  }
  return Uint8Array.from(bytes);
}

function decodeBody(entity: MimeEntity): string {
  const charset = headerParam(entity.headers.get("content-type") ?? "", "charset");
  const encoding = (entity.headers.get("content-transfer-encoding") ?? "").trim().toLowerCase();
  if (encoding === "base64") {
    return decodeBytes(Buffer.from(entity.body.replace(/\s+/g, ""), "base64"), charset);
  }
  if (encoding === "quoted-printable") {
    return decodeBytes(quotedPrintableBytes(entity.body), charset);
  }
  return entity.body;
}

// RFC 2047: "=?UTF-8?B?...?=" bzw. "=?UTF-8?Q?...?=" in Kopfzeilen
export function decodeEncodedWords(value: string): string {
  let result = "";
  let rest = value;
  for (let guard = 0; guard < 50; guard += 1) {
    const start = rest.indexOf("=?");
    const end = start >= 0 ? rest.indexOf("?=", start + 2) : -1;
    if (start < 0 || end < 0) {
      break;
    }
    const [charset, kind, payload] = rest.slice(start + 2, end).split("?");
    result += rest.slice(0, start);
    if (charset !== undefined && payload !== undefined && (kind === "B" || kind === "b")) {
      result += decodeBytes(Buffer.from(payload, "base64"), charset);
    } else if (charset !== undefined && payload !== undefined && (kind === "Q" || kind === "q")) {
      result += decodeBytes(quotedPrintableBytes(payload, true), charset);
    } else {
      result += rest.slice(start, end + 2);
    }
    rest = rest.slice(end + 2);
    // Leerraum zwischen zwei kodierten Woertern gehoert nicht zum Text
    if (rest.trimStart().startsWith("=?")) {
      rest = rest.trimStart();
    }
  }
  return result + rest;
}

function splitMultipart(body: string, boundary: string): string[] {
  const marker = `--${boundary}`;
  const parts: string[] = [];
  const chunks = body.split(`\n${marker}`);
  // Das erste Stueck ist die Vorrede (oder beginnt direkt mit der Grenze)
  const first = chunks[0] ?? "";
  const rest = first.startsWith(marker) ? [first.slice(marker.length), ...chunks.slice(1)] : chunks.slice(1);
  for (const chunk of rest) {
    if (chunk.startsWith("--")) {
      break;
    }
    parts.push(chunk.replace(/^[ \t]*\n/, ""));
    if (parts.length >= MAX_PARTS) {
      break;
    }
  }
  return parts;
}

interface FoundBodies {
  html: string | null;
  text: string | null;
}

function collectBodies(raw: string, depth: number, found: FoundBodies, budget: { parts: number }): void {
  budget.parts += 1;
  if (depth > MAX_DEPTH || budget.parts > MAX_PARTS) {
    return;
  }
  const entity = splitEntity(raw);
  const contentType = entity.headers.get("content-type") ?? "text/plain";
  const type = (contentType.split(";")[0] ?? "").trim().toLowerCase();
  const boundary = headerParam(contentType, "boundary");
  if (type.startsWith("multipart/") && boundary) {
    for (const part of splitMultipart(entity.body, boundary)) {
      collectBodies(part, depth + 1, found, budget);
    }
  } else if (type === "text/html" && found.html === null) {
    found.html = decodeBody(entity);
  } else if (type === "text/plain" && found.text === null) {
    found.text = decodeBody(entity);
  }
}

// ---------- HTML -> Zeilen ----------

const BLOCK_TAGS = new Set(["div", "p", "br", "tr", "td", "th", "li", "table", "h1", "h2", "h3", "h4", "h5", "h6"]);
const SKIPPED_TAGS = ["style", "script", "head"];

function tagName(tag: string): string {
  const inner = tag.startsWith("/") ? tag.slice(1) : tag;
  let end = 0;
  while (end < inner.length && /[a-zA-Z0-9]/.test(inner.charAt(end))) {
    end += 1;
  }
  return inner.slice(0, end).toLowerCase();
}

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]{2,6});/g, (whole, name: string) => {
    if (name.startsWith("#x") || name.startsWith("#X")) {
      const code = Number.parseInt(name.slice(2), 16);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    }
    if (name.startsWith("#")) {
      const code = Number.parseInt(name.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

// Entfernt die Tags (Block-Tags werden zu Zeilenumbruechen) und liefert die nicht leeren, bereinigten Textzeilen.
export function htmlToLines(html: string): string[] {
  let out = "";
  let i = 0;
  while (i < html.length) {
    const open = html.indexOf("<", i);
    if (open < 0) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, open);
    const close = html.indexOf(">", open + 1);
    if (close < 0) {
      break;
    }
    const tag = html.slice(open + 1, close);
    const name = tagName(tag);
    i = close + 1;
    if (!tag.startsWith("/") && SKIPPED_TAGS.includes(name)) {
      const end = html.toLowerCase().indexOf(`</${name}`, i);
      const skipTo = end < 0 ? -1 : html.indexOf(">", end);
      i = skipTo < 0 ? html.length : skipTo + 1;
    } else if (BLOCK_TAGS.has(name)) {
      out += "\n";
    }
  }
  return decodeEntities(out)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "")
    .slice(0, MAX_LINES);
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

function bodyLines(found: FoundBodies): string[] {
  if (found.html !== null) {
    return htmlToLines(found.html);
  }
  return (found.text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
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
