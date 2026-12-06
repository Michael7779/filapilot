import type { WishlistStockEntry, WishlistStockPreview } from "@filapilot/shared";

// Gewaehltes Lager je Wunsch (Wunsch-ID -> Lager-ID)
export type StockChoices = Record<string, string>;

// Vorbelegung: das vorgeschlagene Lager (das der Person, die den Wunsch hatte), sonst das erste Lager, in dem man anlegen darf.
// Wuensche, aus denen nichts angelegt werden kann, bekommen keine Vorbelegung.
export function defaultStockChoices(preview: WishlistStockPreview): StockChoices {
  const allowed = new Set(preview.inventories.map((inventory) => inventory.id));
  const fallback = preview.inventories[0]?.id ?? "";
  const choices: StockChoices = {};
  for (const entry of preview.entries) {
    if (entry.blockReason === null) {
      choices[entry.itemId] = entry.suggestedInventoryId !== null && allowed.has(entry.suggestedInventoryId) ? entry.suggestedInventoryId : fallback;
    }
  }
  return choices;
}

// Was beim Anlegen geschickt wird: alle anlegbaren Wuensche mit gewaehltem Lager.
export function selectedStockEntries(entries: readonly WishlistStockEntry[], choices: StockChoices): { itemId: string; inventoryId: string }[] {
  return entries
    .filter((entry) => entry.blockReason === null && (choices[entry.itemId] ?? "") !== "")
    .map((entry) => ({ itemId: entry.itemId, inventoryId: choices[entry.itemId] ?? "" }));
}

export function stockSummary(entries: readonly WishlistStockEntry[], choices: StockChoices): { items: number; spools: number } {
  const selected = new Set(selectedStockEntries(entries, choices).map((entry) => entry.itemId));
  const chosen = entries.filter((entry) => selected.has(entry.itemId));
  return { items: chosen.length, spools: chosen.reduce((sum, entry) => sum + entry.quantity, 0) };
}
