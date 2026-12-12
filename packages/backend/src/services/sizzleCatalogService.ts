import { z } from "zod";
import type { SizzleProduct as PrismaSizzleProduct } from "@prisma/client";
import type { SizzleCatalog, SizzleProduct, SizzleRefreshPhase, SizzleRefreshStatus } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { logger } from "../logger.js";
import { AppError } from "../lib/apiResult.js";
import { parseShopifyProducts, type ParsedVariant } from "./sizzleShopParser.js";
import { isShopPaused, noteShopThrottled, resetShopPause, retryAfterMs, ShopThrottledError } from "./sizzleShopPause.js";

export { parseShopifyProducts, priceToCents, type ParsedVariant } from "./sizzleShopParser.js";

// Threat-Model (siehe docs/requirements/sizzle.md): Der Abruf nutzt eine feste Adresse ohne Anteil aus Nutzereingaben (kein
// SSRF). Die Antwort ist fremde Daten: jedes Produkt wird per Zod geprueft und ein kaputtes uebersprungen; Bild-URLs muessen
// https sein, der Handle darf nur [a-z0-9-] enthalten (kommt in einen Link), Preise werden exakt aus dem Text gelesen. Ein
// leerer oder kaputter Abruf aendert den Katalog nie (sonst wuerde ein Shop-Ausfall alle Produkte deaktivieren).

export const SHOP_ORIGIN = "https://sizzlebrothers.de";
const PRODUCTS_URL = `${SHOP_ORIGIN}/collections/all/products.json`;
const PAGE_SIZE = 250;
const MAX_PAGES = 10;
const FETCH_TIMEOUT_MS = 20_000;
// Kleines Bild fuer die Listen (die Shopify-CDN skaliert per ?width=)
const THUMBNAIL_WIDTH = 160;

// signal: ein Abbruch durch den Benutzer (zusaetzlich zum eigenen Zeitlimit)
export type PageFetcher = (page: number, signal?: AbortSignal) => Promise<unknown>;

async function fetchShopPage(page: number, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${PRODUCTS_URL}?limit=${PAGE_SIZE}&page=${page}`, {
      signal: AbortSignal.any([AbortSignal.timeout(FETCH_TIMEOUT_MS), ...(signal ? [signal] : [])]),
      headers: { Accept: "application/json", "User-Agent": "FilaPilot (self-hosted)" }
    });
  } catch (err) {
    if (signal?.aborted) {
      // Vom Benutzer abgebrochen, kein Fehler des Shops
      throw err;
    }
    logger.warn("SizzleBrothers-Shop nicht erreichbar", { err });
    throw new AppError("UPSTREAM_ERROR", "Der SizzleBrothers-Shop ist gerade nicht erreichbar.");
  }
  if (response.status === 429) {
    logger.warn("SizzleBrothers-Shop bremst automatische Abfragen (429)", { retryAfter: response.headers.get("retry-after") });
    throw new ShopThrottledError(retryAfterMs(response.headers.get("retry-after")));
  }
  if (!response.ok) {
    logger.warn("SizzleBrothers-Shop antwortet mit einem Fehler", { status: response.status });
    throw new AppError("UPSTREAM_ERROR", `Der SizzleBrothers-Shop antwortet mit Fehler ${response.status}.`);
  }
  try {
    return await response.json();
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    logger.warn("SizzleBrothers-Shop lieferte kein lesbares JSON", { err });
    throw new AppError("UPSTREAM_ERROR", "Die Antwort des SizzleBrothers-Shops ist nicht lesbar.");
  }
}

let pageFetcher: PageFetcher = fetchShopPage;

// Nur fuer Tests: ersetzt den Abruf beim Shop (nie gegen den echten Shop testen); null = zurueck zum echten Abruf.
export function setCatalogFetcherForTests(fetcher: PageFetcher | null): void {
  pageFetcher = fetcher ?? fetchShopPage;
}

// Holt alle Seiten des Shops (Schritt "fetch"): weitere Seiten gibt es nur, wenn die Seite voll war.
async function fetchAllPages(fetchPage: PageFetcher, signal: AbortSignal): Promise<unknown[]> {
  const pages: unknown[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const raw = await fetchPage(page, signal);
    // Eine Antwort nach dem Abbruch (der Abruf hat das Signal ignoriert) wird verworfen
    signal.throwIfAborted();
    pages.push(raw);
    if (z.object({ products: z.array(z.unknown()) }).parse(raw).products.length < PAGE_SIZE) {
      break;
    }
  }
  return pages;
}

function parseAllPages(pages: readonly unknown[]): ParsedVariant[] {
  return pages.flatMap((raw, index) => {
    const { variants, skipped } = parseShopifyProducts(raw);
    if (skipped > 0) {
      logger.warn("Einige Shop-Produkte waren unbrauchbar und wurden uebersprungen", { page: index + 1, skipped });
    }
    return variants;
  });
}

export interface SyncResult {
  total: number;
  deactivated: number;
}

const IDLE_STATUS: SizzleRefreshStatus = { state: "idle", phase: null, startedAt: null, finishedAt: null, total: null, message: null };
let running: Promise<SyncResult> | null = null;
let controller: AbortController | null = null;
let lastAttemptAt: Date | null = null;
let progress: SizzleRefreshStatus = IDLE_STATUS;

export function getRefreshStatus(): SizzleRefreshStatus {
  return { ...progress };
}

function setPhase(phase: SizzleRefreshPhase): void {
  progress = { ...progress, phase };
}

// Bricht einen laufenden Abgleich ab (Abruf beim Shop wird beendet, es wird nichts gespeichert). Ab dem Speichern geht das nicht
// mehr - das dauert nur einen Moment und laesst die Datenbank sonst halb aktualisiert zurueck. Liefert, ob abgebrochen wurde.
export function cancelCatalogSync(): boolean {
  if (!running || !controller || progress.phase === "save") {
    return false;
  }
  controller.abort();
  return true;
}

// Gleicht den Katalog mit dem Shop ab: neue/geaenderte Varianten werden gespeichert, nicht mehr gelieferte auf inaktiv gesetzt
// (nie geloescht, bestehende Wuensche bleiben lesbar). Gleichzeitige Aufrufe teilen sich einen Lauf; der Stand steht in getRefreshStatus().
export function syncCatalog(): Promise<SyncResult> {
  if (!running) {
    const own = new AbortController();
    controller = own;
    running = runTracked(own.signal).finally(() => {
      running = null;
      controller = null;
    });
  }
  return running;
}

async function runTracked(signal: AbortSignal): Promise<SyncResult> {
  const startedAt = new Date();
  lastAttemptAt = startedAt;
  progress = { state: "running", phase: "fetch", startedAt, finishedAt: null, total: null, message: null };
  try {
    const result = await runSync(pageFetcher, startedAt, signal);
    progress = { state: "done", phase: null, startedAt, finishedAt: new Date(), total: result.total, message: null };
    return result;
  } catch (err) {
    if (signal.aborted) {
      progress = { state: "cancelled", phase: null, startedAt, finishedAt: new Date(), total: null, message: null };
      throw new AppError("CONFLICT", "Die Aktualisierung wurde abgebrochen.");
    }
    if (err instanceof ShopThrottledError) {
      noteShopThrottled(err.retryAfterMs);
    }
    if (!(err instanceof AppError)) {
      logger.error("Abgleich des SizzleBrothers-Katalogs fehlgeschlagen", { err });
    }
    const message = err instanceof AppError ? err.message : "Die Aktualisierung ist fehlgeschlagen.";
    progress = { state: "error", phase: null, startedAt, finishedAt: new Date(), total: null, message };
    throw err;
  }
}

async function runSync(fetchPage: PageFetcher, now: Date, signal: AbortSignal): Promise<SyncResult> {
  const pages = await fetchAllPages(fetchPage, signal);
  setPhase("parse");
  const variants = parseAllPages(pages);
  if (variants.length === 0) {
    throw new AppError("UPSTREAM_ERROR", "Der SizzleBrothers-Shop lieferte keine Produkte.");
  }
  const fields = (variant: ParsedVariant) => ({
    shopifyProductId: variant.shopifyProductId,
    handle: variant.handle,
    title: variant.title,
    variantTitle: variant.variantTitle,
    productType: variant.productType,
    imageUrl: variant.imageUrl,
    priceCents: variant.priceCents,
    available: variant.available,
    active: true,
    syncedAt: now
  });
  signal.throwIfAborted();
  setPhase("save");
  const deactivated = await prisma.$transaction(
    async (tx) => {
      for (const variant of variants) {
        await tx.sizzleProduct.upsert({
          where: { shopifyVariantId: variant.shopifyVariantId },
          create: { shopifyVariantId: variant.shopifyVariantId, ...fields(variant) },
          update: fields(variant),
          select: { id: true }
        });
      }
      return tx.sizzleProduct.updateMany({
        where: { active: true, shopifyVariantId: { notIn: variants.map((variant) => variant.shopifyVariantId) } },
        data: { active: false, syncedAt: now }
      });
    },
    { timeout: 60_000 }
  );
  logger.info("SizzleBrothers-Katalog abgeglichen", { total: variants.length, deactivated: deactivated.count });
  return { total: variants.length, deactivated: deactivated.count };
}

// Faellig, wenn der letzte Abgleich (oder Versuch - auch ein fehlgeschlagener) laenger als die Mindestpause zurueckliegt.
export function isCatalogDue(lastSyncedAt: Date | null, lastAttempt: Date | null, now: Date, minIntervalMs: number): boolean {
  const latest = Math.max(lastSyncedAt?.getTime() ?? 0, lastAttempt?.getTime() ?? 0);
  return latest === 0 || now.getTime() - latest >= minIntervalMs;
}

export async function lastCatalogSyncAt(): Promise<Date | null> {
  const result = await prisma.sizzleProduct.aggregate({ _max: { syncedAt: true } });
  return result._max.syncedAt;
}

// Gleicht nur ab, wenn es faellig ist; liefert, ob abgeglichen wurde. Fehler des Shops werden weitergeworfen.
export async function refreshCatalogIfDue(minIntervalMs: number): Promise<boolean> {
  if (isShopPaused(true)) {
    return false;
  }
  if (!isCatalogDue(await lastCatalogSyncAt(), lastAttemptAt, new Date(), minIntervalMs)) {
    return false;
  }
  await syncCatalog();
  return true;
}

// Gleicht im Hintergrund ab und kehrt sofort zurueck (der Stand steht in getRefreshStatus). Mit Mindestpause (> 0) nur, wenn der
// letzte Abgleich oder Versuch lange genug her ist (Aufruf der Seite); mit 0 immer (Knopf). Laeuft schon einer, wird er nicht doppelt gestartet.
export async function startCatalogRefresh(minIntervalMs: number): Promise<{ started: boolean; status: SizzleRefreshStatus }> {
  const notStarted = (): { started: boolean; status: SizzleRefreshStatus } => ({ started: false, status: getRefreshStatus() });
  // Hat der Shop gebremst, wird nicht erneut gefragt; der Stand mit dem Grund bleibt stehen
  if (running || isShopPaused(minIntervalMs > 0)) {
    return notStarted();
  }
  if (minIntervalMs > 0 && !isCatalogDue(await lastCatalogSyncAt(), lastAttemptAt, new Date(), minIntervalMs)) {
    return notStarted();
  }
  if (running) {
    return notStarted();
  }
  // Das Ergebnis steht im Status, ein Fehler ist in runTracked bzw. beim Abruf schon protokolliert
  syncCatalog().catch(() => undefined);
  return { started: true, status: getRefreshStatus() };
}

// Nach einem Neustart weiss der Speicher nichts mehr vom letzten Versuch (Tests).
export function resetCatalogAttemptForTests(): void {
  lastAttemptAt = null;
  progress = IDLE_STATUS;
  resetShopPause();
}

function smallImage(url: string | null): string | null {
  if (!url) {
    return null;
  }
  try {
    const small = new URL(url);
    small.searchParams.set("width", String(THUMBNAIL_WIDTH));
    return small.toString();
  } catch {
    return null;
  }
}

export function toPublicProduct(row: PrismaSizzleProduct): SizzleProduct {
  return {
    id: row.id,
    productKey: row.shopifyProductId,
    title: row.title,
    variantTitle: row.variantTitle,
    productType: row.productType,
    imageUrl: smallImage(row.imageUrl),
    url: `${SHOP_ORIGIN}/products/${row.handle}`,
    priceCents: row.priceCents,
    available: row.available,
    active: row.active
  };
}

export async function loadCatalog(): Promise<SizzleCatalog> {
  const [rows, syncedAt] = await Promise.all([
    prisma.sizzleProduct.findMany({ where: { active: true }, orderBy: [{ title: "asc" }, { priceCents: "asc" }], take: 1000 }),
    lastCatalogSyncAt()
  ]);
  return { products: rows.map(toPublicProduct), syncedAt };
}
