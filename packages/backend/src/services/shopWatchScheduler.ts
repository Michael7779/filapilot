import { runShopWatchTick } from "./shopWatchService.js";

// Alle 15 Minuten nachsehen, ob Seiten faellig sind (mindestens taeglich, nach einem genannten Termin in den ersten Stunden alle
// 15 Minuten, dann stuendlich - siehe shopWatch.ts im shared-Paket). Ein Durchlauf ohne faellige Seite kostet nur eine Datenbankabfrage
// und fragt den Shop nicht. Nach dem Start etwas warten: direkt nach einem Update gleicht das Skript das Schema erst nach dem Start ab.
export const SHOP_WATCH_INTERVAL_MS = 15 * 60 * 1000;
const STARTUP_DELAY_MS = 2 * 60_000;

export function startShopWatchScheduler(): void {
  setTimeout(() => void runShopWatchTick(), STARTUP_DELAY_MS).unref();
  setInterval(() => void runShopWatchTick(), SHOP_WATCH_INTERVAL_MS).unref();
}
