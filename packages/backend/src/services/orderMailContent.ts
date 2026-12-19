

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

export const MAX_PARTS = 40;

export const MAX_DEPTH = 6;

export const MAX_LINES = 4_000;

// ---------- MIME ----------

export interface MimeEntity {
  headers: Map<string, string>;
  body: string;
}

export function splitEntity(raw: string): MimeEntity {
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

export function headerParam(value: string, name: string): string | null {
  for (const part of value.split(";").slice(1)) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim().toLowerCase() === name) {
      return part.slice(eq + 1).trim().replace(/^"|"$/g, "");
    }
  }
  return null;
}

export function decodeBytes(bytes: Uint8Array, charset: string | null): string {
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

export function isHex(text: string): boolean {
  return text.length === 2 && /^[0-9a-fA-F]{2}$/.test(text);
}

export function quotedPrintableBytes(text: string, underscoreIsSpace = false): Uint8Array {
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

export function decodeBody(entity: MimeEntity): string {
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

export function splitMultipart(body: string, boundary: string): string[] {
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

export interface FoundBodies {
  html: string | null;
  text: string | null;
}

export function collectBodies(raw: string, depth: number, found: FoundBodies, budget: { parts: number }): void {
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

export const BLOCK_TAGS = new Set(["div", "p", "br", "tr", "td", "th", "li", "table", "h1", "h2", "h3", "h4", "h5", "h6"]);

export const SKIPPED_TAGS = ["style", "script", "head"];

export function tagName(tag: string): string {
  const inner = tag.startsWith("/") ? tag.slice(1) : tag;
  let end = 0;
  while (end < inner.length && /[a-zA-Z0-9]/.test(inner.charAt(end))) {
    end += 1;
  }
  return inner.slice(0, end).toLowerCase();
}

export const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(text: string): string {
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

export function bodyLines(found: FoundBodies): string[] {
  if (found.html !== null) {
    return htmlToLines(found.html);
  }
  return (found.text ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
