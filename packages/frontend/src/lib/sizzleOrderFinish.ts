import type { SizzleWish } from "@filapilot/shared";

export interface SizzleOrderActions {
  // Offene Wuensche der Bestellliste, die "Alle als bestellt" auf Bestellt setzt
  toOrderIds: string[];
  // Noch nicht erledigte Wuensche der Bestellliste, die "Bestellung abschliessen" auf Erledigt setzt
  toFinishIds: string[];
  // Anzahl der Wuensche in der Bestellliste (fuer die Rueckfrage)
  orderCount: number;
}

// Sammel-Aktionen der SizzleBrothers-Bestellliste; Wuensche ausserhalb der Bestellliste bleiben unberuehrt.
export function sizzleOrderActions(wishes: readonly SizzleWish[]): SizzleOrderActions {
  const inOrder = wishes.filter((wish) => wish.inOrder);
  return {
    toOrderIds: inOrder.filter((wish) => wish.status === "OPEN").map((wish) => wish.id),
    toFinishIds: inOrder.filter((wish) => wish.status !== "DONE").map((wish) => wish.id),
    orderCount: inOrder.length
  };
}
