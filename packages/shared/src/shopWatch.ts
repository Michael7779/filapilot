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

// Der Zeitplan laeuft alle 15 Minuten; die Zeiten sind knapp darunter bzw. darueber angesetzt, damit eine Seite beim passenden Durchlauf
// faellig ist und nicht einen Durchlauf zu spaet (ein Zeitgeber kann ein paar Millisekunden zu frueh oder zu spaet ausloesen).
// Jede Seite wird mindestens einmal am Tag gelesen. Nennt der Shop einen Termin und ist er erreicht, aber die Variante noch ausverkauft,
// wird die Seite in den ersten Stunden alle 15 Minuten gelesen (Filament ist nach dem Nachschub oft schnell wieder weg), bis zum dritten
// Tag stuendlich, danach seltener, weil sich der Termin dann offenbar verschoben hat - bis zu zwei Wochen nach dem Termin.
export const DAILY_CHECK_MS = 23 * 3_600_000;
export const DUE_URGENT_CHECK_MS = 13 * 60_000;
export const DUE_URGENT_WINDOW_MS = 6 * 3_600_000;
export const DUE_CHECK_MS = 55 * 60_000;
export const DUE_FRESH_WINDOW_MS = 3 * 24 * 3_600_000;
export const DUE_SLOW_CHECK_MS = 6 * 3_600_000;
export const DUE_WINDOW_MS = 14 * 24 * 3_600_000;
// Nach einem normalen Fehler (Netz, Zeitueberschreitung, Serverfehler) geht es beim naechsten Durchlauf weiter; bremst der Shop
// ausdruecklich (429, 402, 403, 503), wird laenger gewartet, um die Sperre nicht zu verlaengern.
export const FAILURE_BACKOFF_MS = 25 * 60_000;
export const THROTTLE_BACKOFF_MS = 3 * 3_600_000;

export interface ShopFailure {
  at: number;
  throttled: boolean;
}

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

function intervalSinceDate(sinceDateMs: number): number {
  if (sinceDateMs <= DUE_URGENT_WINDOW_MS) {
    return DUE_URGENT_CHECK_MS;
  }
  return sinceDateMs <= DUE_FRESH_WINDOW_MS ? DUE_CHECK_MS : DUE_SLOW_CHECK_MS;
}

// Wie oft eine Seite wegen eines erreichten Termins gelesen werden soll (null: kein erreichter Termin einer noch ausverkauften Variante,
// der nicht laenger als zwei Wochen zurueckliegt)
function dueCheckInterval(item: AvailabilitySubject, state: BambuShopState | null, now: number): number | null {
  let interval: number | null = null;
  for (const variant of relevantShopVariants(item, state)) {
    const at = variant.restockAt === null ? Number.NaN : Date.parse(variant.restockAt);
    if (!variant.available && at <= now && at >= now - DUE_WINDOW_MS) {
      const wanted = intervalSinceDate(now - at);
      interval = interval === null ? wanted : Math.min(interval, wanted);
    }
  }
  return interval;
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

function failedRecently(handle: string, failures: Readonly<Record<string, ShopFailure>>, now: number): boolean {
  const failure = Object.hasOwn(failures, handle) ? failures[handle] : undefined;
  return failure !== undefined && now - failure.at < (failure.throttled ? THROTTLE_BACKOFF_MS : FAILURE_BACKOFF_MS);
}

// Das kleinste Intervall, in dem die Wuensche einer Seite wegen eines erreichten Termins nachgelesen werden sollen (null: keines)
function shortestDueInterval(group: readonly AvailabilitySubject[], state: BambuShopState | null, now: number): number | null {
  const intervals = group.map((wish) => dueCheckInterval(wish, state, now)).filter((value): value is number => value !== null);
  return intervals.length > 0 ? Math.min(...intervals) : null;
}

// Die Seiten, die jetzt abgefragt werden sollen: nie gelesene, seit einem Tag nicht gelesene, und solche mit erreichtem Termin, die seit
// einer Stunde (in den ersten drei Tagen) bzw. sechs Stunden nicht gelesen wurden. Seiten mit einem Fehler werden kurz uebersprungen.
export function handlesToCheck(
  wishes: readonly AvailabilitySubject[],
  state: BambuShopState | null,
  failures: Readonly<Record<string, ShopFailure>>,
  now: number
): string[] {
  const due: string[] = [];
  for (const [handle, group] of [...groupByHandle(wishes)].sort(([a], [b]) => a.localeCompare(b))) {
    if (failedRecently(handle, failures, now)) {
      continue;
    }
    const age = ageOfPage(handle, state, now);
    const dueInterval = shortestDueInterval(group, state, now);
    if (age >= DAILY_CHECK_MS || (dueInterval !== null && age >= dueInterval)) {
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
