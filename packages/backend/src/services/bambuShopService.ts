import {
  BAMBU_MANUFACTURER_NAME,
  bambuShopHandle,
  bambuShopHandleFromUrl,
  bambuShopProductUrl,
  parseShopVariantName,
  type BambuShopState,
  type ShopFailure,
  type ShopVariant
} from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { logger } from "../logger.js";
import { prisma } from "../prisma.js";

// Threat-Model (siehe docs/requirements/wishlist.md): Die Adressen der Produktseiten kommen ausschliesslich aus der festen Liste
// in bambuShop.ts (kein Anteil aus Nutzereingaben, kein SSRF, Weiterleitungen werden nicht verfolgt). Die Antwort ist fremde Daten:
// es wird nur gelesen, was wie eine Variante aussieht (Name, Preis, Verfuegbarkeit), mit Laengen- und Mengengrenzen; ein Fehler
// oder eine unbrauchbare Seite (z.B. eine Pruefseite des Shops) aendert den bisherigen Stand nie. Es wird nichts umgangen: eine
// normale Seitenabfrage mit ehrlicher Kennung, hoechstens eine Abfrage-Runde pro Minute, eine Seite nach der anderen mit Pause.

const FETCH_TIMEOUT_MS = 20_000;
const MAX_PAGE_CHARS = 8_000_000;
const MAX_VARIANTS_PER_PAGE = 400;
const MAX_NAME_CHARS = 200;
const MAX_PRICE_TEXT_CHARS = 12;
export const MIN_REFRESH_INTERVAL_MS = 60_000;
const PAUSE_BETWEEN_PAGES_MS = 1_000;
// Mehr Produktseiten fragt eine Runde nicht ab (Filament zuerst): schuetzt den Shop vor einer Liste voller Zubehoer-Links.
export const MAX_PAGES_PER_REFRESH = 60;

export function priceTextToCents(text: string): number | null {
  const [whole = "", fraction, ...rest] = text.trim().split(".");
  if (rest.length > 0 || !/^\d{1,6}$/.test(whole) || (fraction !== undefined && !/^\d{1,2}$/.test(fraction))) {
    return null;
  }
  return Number(whole) * 100 + Number((fraction ?? "").padEnd(2, "0"));
}

function isAvailable(schemaAvailability: string): boolean {
  return schemaAvailability === "InStock" || schemaAvailability === "LimitedAvailability";
}

interface ShopOffer {
  priceText: string;
  availability: string;
  id: string | null;
}

// Liest Preis, Verfuegbarkeit und die Nummer der Variante (aus der Adresse "...?id=123") aus dem Angebot einer Variante.
function readOffer(body: string): ShopOffer | null {
  const priceText = /"price":\s*"?([0-9.]{1,12})"?/.exec(body)?.[1];
  const availability = /"availability":\s*"https?:\/\/schema\.org\/(\w{1,40})"/.exec(body)?.[1];
  if (priceText === undefined || availability === undefined) {
    return null;
  }
  return { priceText, availability, id: /"url":\s*"[^"]{0,300}?[?&]id=(\d{1,20})"/.exec(body)?.[1] ?? null };
}

// Die Seitendaten des Shops stehen in Bloecken, die mitten in einem Wert getrennt sein koennen; diese Trennstelle wird vor dem Lesen entfernt.
const PAGE_DATA_BREAK = '"])</script><script>self.__next_f.push([1,"';
const RESTOCK_LOOKBACK_CHARS = 6_000;

// Ausverkaufte Varianten tragen in den Seitendaten einen Termin ("isSoldOut":true,"eta":"1796918399000", Millisekunden seit 1970), ab dem der
// Shop sie voraussichtlich wieder versendet. Die Variante ist die zuletzt davor genannte "id". Nur 13-stellige Werte werden gelesen.
function readRestockTimes(text: string): Map<string, string> {
  const times = new Map<string, string>();
  for (const match of text.matchAll(/"isSoldOut":true,"eta":"(\d{13})"/g)) {
    const before = text.slice(Math.max(0, match.index - RESTOCK_LOOKBACK_CHARS), match.index);
    const id = [...before.matchAll(/"id":"(\d{6,20})"/g)].at(-1)?.[1];
    if (id !== undefined && !times.has(id)) {
      times.set(id, new Date(Number(match[1])).toISOString());
    }
  }
  return times;
}

// Liest die Varianten aus dem Text der Produktseite. Die Seite bettet je Variante ein schema.org-Angebot ein ("name", "offers" mit
// "price" und "availability"); je nach Einbettung stehen die Anfuehrungszeichen maskiert (\") - das wird vorher geglaettet.
// Ungueltige Eintraege werden uebersprungen.
export function extractShopVariants(page: string): ShopVariant[] {
  const text = page.replaceAll('\\"', '"').replaceAll(PAGE_DATA_BREAK, "");
  const restockTimes = readRestockTimes(text);
  const variants: ShopVariant[] = [];
  const seen = new Set<string>();
  // Das Angebot wird bis zur ersten Klammer gelesen: bei reduzierten Artikeln folgt auf die Verfuegbarkeit ein eigener Block mit dem
  // durchgestrichenen Preis ("priceSpecification"), der nicht zum Preis der Variante gehoert.
  for (const match of text.matchAll(/"name":\s*"([^"\\]{1,200})",\s*"offers":\s*\{([^{}]{0,1500})/g)) {
    const [, name = "", body = ""] = match;
    const offer = readOffer(body);
    const priceCents = offer ? priceTextToCents(offer.priceText.slice(0, MAX_PRICE_TEXT_CHARS)) : null;
    const key = `${name}|${offer?.priceText}`;
    if (!offer || priceCents === null || name.length > MAX_NAME_CHARS || seen.has(key)) {
      continue;
    }
    seen.add(key);
    const available = isAvailable(offer.availability);
    const restockAt = !available && offer.id !== null ? (restockTimes.get(offer.id) ?? null) : null;
    variants.push({ ...parseShopVariantName(name), priceCents, available, id: offer.id, restockAt });
    if (variants.length >= MAX_VARIANTS_PER_PAGE) {
      break;
    }
  }
  return variants;
}

// Holt den Text einer Produktseite. Weiterleitungen werden nicht verfolgt (eine Pruefseite des Shops ist keine Antwort).
export type ShopPageFetcher = (handle: string) => Promise<string>;

// Antwortet der Shop mit einem Fehlerstatus; 429/402/403/503 gelten als "der Shop bremst" (Zeitplan wartet dann laenger)
export class ShopHttpError extends Error {
  constructor(public readonly status: number) {
    super(`Antwort ${status}`);
  }
}
const THROTTLE_STATUSES: readonly number[] = [402, 403, 429, 503];

async function fetchProductPage(handle: string): Promise<string> {
  const response = await fetch(bambuShopProductUrl(handle), {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "text/html", "Accept-Language": "de-DE,de;q=0.9", "User-Agent": "FilaPilot (self-hosted)" }
  });
  if (!response.ok) {
    throw new ShopHttpError(response.status);
  }
  const text = await response.text();
  if (text.length > MAX_PAGE_CHARS) {
    throw new Error("Antwort zu gross");
  }
  return text;
}

let pageFetcher: ShopPageFetcher = fetchProductPage;
let pauseMs = PAUSE_BETWEEN_PAGES_MS;

// Nur fuer Tests: ersetzt den Abruf (nie gegen den echten Shop testen) und die Pause; null = zurueck zum Normalzustand.
export function setShopPageFetcherForTests(fetcher: ShopPageFetcher | null, pause = PAUSE_BETWEEN_PAGES_MS): void {
  pageFetcher = fetcher ?? fetchProductPage;
  pauseMs = fetcher ? pause : PAUSE_BETWEEN_PAGES_MS;
}

const products: BambuShopState["products"] = {};
// Wann das Lesen einer Seite zuletzt scheiterte (der Zeitplan wartet danach einige Stunden, statt den Shop zu bedraengen)
const failedAt = new Map<string, ShopFailure>();
let lastRefreshStartedAt = 0;
let running = false;

// Nur fuer Tests
export function resetShopStateForTests(): void {
  for (const handle of Object.keys(products)) {
    delete products[handle];
  }
  failedAt.clear();
  lastRefreshStartedAt = 0;
  running = false;
}

export function getShopFailures(): Record<string, ShopFailure> {
  return Object.fromEntries(failedAt);
}

export function getShopState(): BambuShopState {
  const checked = Object.values(products).map((product) => product.checkedAt);
  return { checkedAt: checked.length > 0 ? checked.reduce((a, b) => (a > b ? a : b)) : null, products: { ...products } };
}

// Die Produktseiten, auf die Zubehoer-Wuensche (nicht erledigt) mit ihrem Link zeigen. Nur Links des EU-Shops zaehlen; die Adresse der
// Seite wird aus dem Namen neu gebaut (bambuShopProductUrl), der Link des Nutzers wird nie selbst aufgerufen.
async function accessoryHandles(): Promise<string[]> {
  const rows = await prisma.wishlistItem.findMany({
    where: { kind: "ACCESSORY", status: { not: "DONE" }, shopUrl: { not: null } },
    select: { shopUrl: true },
    distinct: ["shopUrl"],
    take: 500
  });
  return rows.flatMap((row) => (row.shopUrl ? [bambuShopHandleFromUrl(row.shopUrl)] : [])).filter((handle): handle is string => handle !== null);
}

// Die Produktseiten, die die Wuensche der Wunschliste (nicht erledigt) brauchen - aus der Datenbank, nie vom Client.
async function neededHandles(): Promise<string[]> {
  const rows = await prisma.wishlistItem.findMany({
    where: { status: { not: "DONE" }, manufacturer: { is: { name: BAMBU_MANUFACTURER_NAME } }, material: { isNot: null } },
    select: { manufacturer: { select: { name: true } }, material: { select: { name: true } } },
    distinct: ["materialId"]
  });
  const handles = new Set<string>();
  for (const row of rows) {
    const handle = bambuShopHandle(row.manufacturer?.name, row.material?.name);
    if (handle) {
      handles.add(handle);
    }
  }
  const filament = [...handles].sort();
  const accessories = [...new Set(await accessoryHandles())].filter((handle) => !handles.has(handle)).sort();
  return [...filament, ...accessories].slice(0, MAX_PAGES_PER_REFRESH);
}

async function pause(): Promise<void> {
  if (pauseMs > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, pauseMs));
  }
}

// Liest die Seiten nacheinander (mit Pause); eine unlesbare Seite laesst ihren alten Stand stehen. Gibt die Zahl der Fehler zurueck.
async function readPages(handles: readonly string[], now: number): Promise<number> {
  let failed = 0;
  for (const [index, handle] of handles.entries()) {
    if (index > 0) {
      await pause();
    }
    try {
      const variants = extractShopVariants(await pageFetcher(handle));
      if (variants.length === 0) {
        throw new Error("keine Varianten gefunden");
      }
      products[handle] = { checkedAt: new Date(now).toISOString(), variants };
      failedAt.delete(handle);
    } catch (err) {
      failed += 1;
      failedAt.set(handle, { at: now, throttled: err instanceof ShopHttpError && THROTTLE_STATUSES.includes(err.status) });
      logger.warn("Bambu-Shop: Produktseite nicht lesbar", { handle, err });
    }
  }
  return failed;
}

// Fuer den Zeitplan: liest genau diese Seiten (die Namen kommen aus der Datenbank, nie vom Client). Laeuft gerade eine Runde, passiert nichts.
export async function refreshShopPages(handles: readonly string[], now = Date.now()): Promise<{ started: boolean; failed: number }> {
  if (running) {
    return { started: false, failed: 0 };
  }
  running = true;
  try {
    return { started: true, failed: await readPages(handles, now) };
  } finally {
    running = false;
  }
}

export interface ShopRefreshResult {
  started: boolean;
  failed: number;
  state: BambuShopState;
}

// Fragt die Produktseiten der Wuensche ab (hoechstens eine Runde pro Minute, nie zwei gleichzeitig). Eine Seite, die nicht
// gelesen werden kann, laesst ihren alten Stand stehen; gelingt keine einzige, wird 502 gemeldet.
export async function refreshShopAvailability(now = Date.now()): Promise<ShopRefreshResult> {
  if (running || now - lastRefreshStartedAt < MIN_REFRESH_INTERVAL_MS) {
    return { started: false, failed: 0, state: getShopState() };
  }
  running = true;
  lastRefreshStartedAt = now;
  try {
    const handles = await neededHandles();
    const failed = await readPages(handles, now);
    if (handles.length > 0 && failed === handles.length) {
      throw new AppError("UPSTREAM_ERROR", "Der Bambu-Shop ist gerade nicht lesbar. Die Lieferbarkeit bleibt auf dem letzten Stand.");
    }
    return { started: true, failed, state: getShopState() };
  } finally {
    running = false;
  }
}
