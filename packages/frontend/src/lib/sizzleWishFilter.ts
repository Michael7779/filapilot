import { sizzleProductLabel, type SizzleWish, type WishlistStatus } from "@filapilot/shared";

export interface SizzleWishFilter {
  search: string;
  status: WishlistStatus | "";
  addedBy: string;
}

export const EMPTY_SIZZLE_FILTER: SizzleWishFilter = { search: "", status: "", addedBy: "" };

// Filter der SizzleBrothers-Wunschliste: Status, Person und Suchwoerter (alle muessen vorkommen)
export function matchesSizzleFilter(wish: SizzleWish, filter: SizzleWishFilter): boolean {
  if ((filter.status !== "" && wish.status !== filter.status) || (filter.addedBy !== "" && wish.addedByName !== filter.addedBy)) {
    return false;
  }
  const text = [sizzleProductLabel(wish.product), wish.product.productType, wish.note, wish.addedByName].filter(Boolean).join(" ").toLowerCase();
  return filter.search
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}
