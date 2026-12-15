import { wishlistAvailability, wishlistShopInfo, type AvailabilitySubject, type BambuShopState, type WishlistAvailability, type WishlistItem, type WishlistShopInfo } from "@filapilot/shared";

function subjectOf(item: WishlistItem): AvailabilitySubject {
  return {
    manufacturerName: item.manufacturerName,
    materialName: item.materialName,
    colorName: item.colorName,
    delivery: item.delivery,
    kind: item.kind,
    shopUrl: item.shopUrl
  };
}

export function availabilityOfItem(item: WishlistItem, state: BambuShopState | null): WishlistAvailability {
  return wishlistAvailability(subjectOf(item), state);
}

export function shopInfoOfItem(item: WishlistItem, state: BambuShopState | null): WishlistShopInfo {
  return wishlistShopInfo(subjectOf(item), state);
}

// Shop-Preis (Cent) der ersten Zubehoer-Position der Zeile, zu der der Shop einen kennt - Vorschlag fuer "Preis je Stueck"
export function accessoryShopPrice(items: readonly WishlistItem[], state: BambuShopState | null): number | null {
  for (const item of items) {
    const price = item.kind === "ACCESSORY" ? shopInfoOfItem(item, state).priceCents : null;
    if (price !== null) {
      return price;
    }
  }
  return null;
}

// Wuensche, die noch nicht in der Bestellliste und nicht erledigt sind und im Shop lieferbar. "ready" sind die mit festgelegter
// Lieferform (die gehen direkt in die Bestellliste), "undecided" die lieferbaren, bei denen noch "egal" steht - fuer die muss erst
// jemand Spule oder Nachfuellung festlegen. Zubehoer hat keine Lieferform und ist deshalb immer "ready".
export function deliverableWishes(items: readonly WishlistItem[], state: BambuShopState | null): { ready: string[]; undecided: number } {
  const ready: string[] = [];
  let undecided = 0;
  for (const item of items) {
    if (item.inOrder || item.status === "DONE" || item.stockedAt !== null || availabilityOfItem(item, state) !== "IN_STOCK") {
      continue;
    }
    if (item.kind === "FILAMENT" && item.delivery === "ANY") {
      undecided += 1;
    } else {
      ready.push(item.id);
    }
  }
  return { ready, undecided };
}
