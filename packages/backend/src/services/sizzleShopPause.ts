import { AppError } from "../lib/apiResult.js";

// Der Shop laeuft auf Shopify, das Programme ohne Signatur (Web Bot Auth) streng begrenzt und mit 429 antwortet. Statt weiter
// zu fragen, wird dann gewartet: der Knopf so lange, wie der Shop es nennt (Retry-After), automatische Abrufe mindestens eine Stunde.
export const SHOP_THROTTLE_AUTO_PAUSE_MS = 60 * 60_000;
const MIN_RETRY_MS = 60_000;
const MAX_RETRY_MS = 24 * 60 * 60_000;

export class ShopThrottledError extends AppError {
  constructor(public readonly retryAfterMs: number) {
    super("UPSTREAM_ERROR", "Der SizzleBrothers-Shop bremst gerade automatische Abfragen. Versuch es später noch einmal, die bisherigen Preise bleiben nutzbar.");
  }
}

// Retry-After in Sekunden (fremde Daten): alles Unlesbare zaehlt als eine Minute, mehr als ein Tag wird gekappt.
export function retryAfterMs(header: string | null): number {
  const seconds = header && /^\d+$/.test(header.trim()) ? Number(header.trim()) : 0;
  return Math.min(Math.max(seconds * 1000, MIN_RETRY_MS), MAX_RETRY_MS);
}

let manualUntil = 0;
let autoUntil = 0;

export function noteShopThrottled(waitMs: number): void {
  manualUntil = Date.now() + waitMs;
  autoUntil = Date.now() + Math.max(waitMs, SHOP_THROTTLE_AUTO_PAUSE_MS);
}

export function isShopPaused(automatic: boolean): boolean {
  return Date.now() < (automatic ? autoUntil : manualUntil);
}

export function resetShopPause(): void {
  manualUntil = 0;
  autoUntil = 0;
}
