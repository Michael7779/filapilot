import type { WishlistItem } from "@filapilot/shared";

export interface CompletionPlan {
  // Bestellte oder erledigte Eintraege der Bestellliste: nur sie werden geloescht
  deleteIds: string[];
  // Davon Filament, aus dem noch keine Spulen angelegt wurden
  unstockedIds: string[];
  // Eintraege der Bestellliste, die noch auf "Offen" stehen und deshalb bleiben
  openCount: number;
}

export function completionPlan(items: readonly WishlistItem[]): CompletionPlan {
  const inOrder = items.filter((item) => item.inOrder);
  const done = inOrder.filter((item) => item.status !== "OPEN");
  return {
    deleteIds: done.map((item) => item.id),
    unstockedIds: done.filter((item) => item.kind === "FILAMENT" && !item.stockedAt).map((item) => item.id),
    openCount: inOrder.length - done.length
  };
}
