import {
  BAMBU_MANUFACTURER_NAME,
  bambuShopHandle,
  bambuShopProductUrl,
  parseShopVariantName,
  type BambuShopState,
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

// Liest die Varianten aus dem Text der Produktseite. Die Seite bettet je Variante ein schema.org-Angebot ein ("name", "offers" mit
// "price" und "availability"); je nach Einbettung stehen die Anfuehrungszeichen maskiert (\") - das wird vorher geglaettet.
// Ungueltige Eintraege werden uebersprungen.
export function extractShopVariants(page: string): ShopVariant[] {
  const text = page.replaceAll('\\"', '"');
  const offerPattern = /"name":\s*"([^"\\]{1,200})",\s*"offers":\s*\{[^{}]{0,800}?"price":\s*"?([0-9.]{1,12})"?[^{}]{0,400}?"availability":\s*"https?:\/\/schema\.org\/(\w{1,40})"/g;
  const variants: ShopVariant[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(offerPattern)) {
    const [, name = "", priceText = "", availability = ""] = match;
    const priceCents = priceTextToCents(priceText.slice(0, MAX_PRICE_TEXT_CHARS));
    const key = `${name}|${priceText}`;
    if (priceCents === null || name.length > MAX_NAME_CHARS || seen.has(key)) {
      continue;
    }
    seen.add(key);
    variants.push({ ...parseShopVariantName(name), priceCents, available: isAvailable(availability) });
    if (variants.length >= MAX_VARIANTS_PER_PAGE) {
      break;
    }
  }
  return variants;
}

// Holt den Text einer Produktseite. Weiterleitungen werden nicht verfolgt (eine Pruefseite des Shops ist keine Antwort).
export type ShopPageFetcher = (handle: string) => Promise<string>;

async function fetchProductPage(handle: string): Promise<string> {
  const response = await fetch(bambuShopProductUrl(handle), {
    redirect: "manual",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { Accept: "text/html", "Accept-Language": "de-DE,de;q=0.9", "User-Agent": "FilaPilot (self-hosted)" }
  });
  if (!response.ok) {
    throw new Error(`Antwort ${response.status}`);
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
let lastRefreshStartedAt = 0;
let running = false;

// Nur fuer Tests
export function resetShopStateForTests(): void {
  for (const handle of Object.keys(products)) {
    delete products[handle];
  }
  lastRefreshStartedAt = 0;
  running = false;
}

export function getShopState(): BambuShopState {
  const checked = Object.values(products).map((product) => product.checkedAt);
  return { checkedAt: checked.length > 0 ? checked.reduce((a, b) => (a > b ? a : b)) : null, products: { ...products } };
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
  return [...handles].sort();
}

async function pause(): Promise<void> {
  if (pauseMs > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, pauseMs));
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
        products[handle] = { checkedAt: new Date().toISOString(), variants };
      } catch (err) {
        failed += 1;
        logger.warn("Bambu-Shop: Produktseite nicht lesbar", { handle, err });
      }
    }
    if (handles.length > 0 && failed === handles.length) {
      throw new AppError("UPSTREAM_ERROR", "Der Bambu-Shop ist gerade nicht lesbar. Die Lieferbarkeit bleibt auf dem letzten Stand.");
    }
    return { started: true, failed, state: getShopState() };
  } finally {
    running = false;
  }
}
