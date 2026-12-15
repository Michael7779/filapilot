// Automatische Pruefung im Bambu-Shop: welche Seiten wann abgefragt werden und wer benachrichtigt wird, sobald etwas Ausverkauftes
// wieder lieferbar ist. Reine Funktionen ohne Netz und Datenbank - der Ablauf selbst steht im Backend (shopWatchService.ts).
import {
  bambuShopHandle,
  bambuShopHandleFromUrl,
  relevantShopVariants,
  wishlistAvailability,
  type AvailabilitySubject,
  type BambuShopState
} from "./bambuShop.js";

// Jede Seite wird mindestens einmal am Tag gelesen, nach einem genannten Termin alle paar Stunden (bis zu zwei Wochen lang).
export const DAILY_CHECK_MS = 24 * 3_600_000;
export const DUE_CHECK_MS = 6 * 3_600_000;
export const DUE_WINDOW_MS = 14 * 24 * 3_600_000;
// Nach einem Fehler (Shop bremst, nicht erreichbar) wird diese Seite eine Weile nicht erneut versucht.
export const FAILURE_BACKOFF_MS = 3 * 3_600_000;

export interface WatchableWish extends AvailabilitySubject {
  id: string;
  // Beim Pruefen wurde "ausverkauft" gesehen: wird der Wunsch lieferbar, bekommt sein Besitzer eine Mail.
  restockWatch: boolean;
}

// Die Produktseite eines Wunsches: Filament ueber Hersteller und Material, Zubehoer ueber den Link (nur EU-Shop).
export function shopHandleOfWish(item: AvailabilitySubject): string | null {
  if (item.kind === "ACCESSORY") {
    return item.shopUrl ? bambuShopHandleFromUrl(item.shopUrl) : null;
  }
  return bambuShopHandle(item.manufacturerName, item.materialName);
}

// Ein im Shop genannter Termin, der erreicht ist (aber nicht laenger als zwei Wochen zurueckliegt), fuer eine noch ausverkaufte Variante
function hasDueRestock(item: AvailabilitySubject, state: BambuShopState | null, now: number): boolean {
  return relevantShopVariants(item, state).some((variant) => {
    const at = variant.restockAt === null ? Number.NaN : Date.parse(variant.restockAt);
    return !variant.available && at <= now && at >= now - DUE_WINDOW_MS;
  });
}

function groupByHandle(wishes: readonly AvailabilitySubject[]): Map<string, AvailabilitySubject[]> {
  const byHandle = new Map<string, AvailabilitySubject[]>();
  for (const wish of wishes) {
    const handle = shopHandleOfWish(wish);
    if (handle) {
      byHandle.set(handle, [...(byHandle.get(handle) ?? []), wish]);
    }
  }
  return byHandle;
}

// Seit wann die Seite nicht gelesen wurde (unendlich, wenn nie oder ohne lesbaren Zeitpunkt)
function ageOfPage(handle: string, state: BambuShopState | null, now: number): number {
  const product = state && Object.hasOwn(state.products, handle) ? state.products[handle] : undefined;
  const checked = product ? Date.parse(product.checkedAt) : Number.NaN;
  return Number.isNaN(checked) ? Number.POSITIVE_INFINITY : now - checked;
}

function failedRecently(handle: string, failures: Readonly<Record<string, number>>, now: number): boolean {
  const failedAt = Object.hasOwn(failures, handle) ? failures[handle] : undefined;
  return failedAt !== undefined && now - failedAt < FAILURE_BACKOFF_MS;
}

// Die Seiten, die jetzt abgefragt werden sollen: nie gelesene, seit einem Tag nicht gelesene, und solche mit erreichtem Termin, die seit
// einigen Stunden nicht gelesen wurden. Seiten mit einem Fehler in den letzten Stunden werden uebersprungen.
export function handlesToCheck(
  wishes: readonly AvailabilitySubject[],
  state: BambuShopState | null,
  failures: Readonly<Record<string, number>>,
  now: number
): string[] {
  const due: string[] = [];
  for (const [handle, group] of [...groupByHandle(wishes)].sort(([a], [b]) => a.localeCompare(b))) {
    if (failedRecently(handle, failures, now)) {
      continue;
    }
    const age = ageOfPage(handle, state, now);
    if (age >= DAILY_CHECK_MS || (age >= DUE_CHECK_MS && group.some((wish) => hasDueRestock(wish, state, now)))) {
      due.push(handle);
    }
  }
  return due;
}

export interface RestockPlan {
  // Wuensche, bei denen jetzt "ausverkauft" gesehen wurde und die ab jetzt beobachtet werden
  startWatching: string[];
  // Beobachtete Wuensche, die jetzt lieferbar sind
  notify: string[];
}

// Benachrichtigt wird nur der Wechsel von "ausverkauft" (gesehen) auf "lieferbar" - nie fuer etwas, das nie ausverkauft war.
export function planRestock(wishes: readonly WatchableWish[], state: BambuShopState | null): RestockPlan {
  const plan: RestockPlan = { startWatching: [], notify: [] };
  for (const wish of wishes) {
    const availability = wishlistAvailability(wish, state);
    if (availability === "SOLD_OUT" && !wish.restockWatch) {
      plan.startWatching.push(wish.id);
    } else if (availability === "IN_STOCK" && wish.restockWatch) {
      plan.notify.push(wish.id);
    }
  }
  return plan;
}
