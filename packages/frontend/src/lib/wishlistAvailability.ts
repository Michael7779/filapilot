import { wishlistAvailability, wishlistShopInfo, type BambuShopState, type WishlistAvailability, type WishlistItem, type WishlistShopInfo } from "@filapilot/shared";

export function availabilityOfItem(item: WishlistItem, state: BambuShopState | null): WishlistAvailability {
  return wishlistAvailability(
    { manufacturerName: item.manufacturerName, materialName: item.materialName, colorName: item.colorName, delivery: item.delivery },
    state
  );
}

export function shopInfoOfItem(item: WishlistItem, state: BambuShopState | null): WishlistShopInfo {
  return wishlistShopInfo({ manufacturerName: item.manufacturerName, materialName: item.materialName, colorName: item.colorName, delivery: item.delivery }, state);
}

// Wuensche, die noch nicht in der Bestellliste und nicht erledigt sind und im Shop lieferbar. "ready" sind die mit festgelegter
// Lieferform (die gehen direkt in die Bestellliste), "undecided" die lieferbaren, bei denen noch "egal" steht - fuer die muss erst
// jemand Spule oder Nachfuellung festlegen.
export function deliverableWishes(items: readonly WishlistItem[], state: BambuShopState | null): { ready: string[]; undecided: number } {
  const ready: string[] = [];
  let undecided = 0;
  for (const item of items) {
    if (item.inOrder || item.status === "DONE" || item.stockedAt !== null || availabilityOfItem(item, state) !== "IN_STOCK") {
      continue;
    }
    if (item.delivery === "ANY") {
      undecided += 1;
    } else {
      ready.push(item.id);
    }
  }
  return { ready, undecided };
}
