import { type WishlistDelivery, type WishlistItem } from "@filapilot/shared";

export const WISHLIST_INPUT_CLASS = "rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text-primary)]";

export const DELIVERY_OPTIONS: readonly WishlistDelivery[] = ["ANY", "SPOOL", "REFILL"];

export function toDelivery(value: string): WishlistDelivery {
  return DELIVERY_OPTIONS.find((option) => option === value) ?? "ANY";
}

export interface WishlistFormProps {
  // Sammelbestellung bei einer Verbindung: dort traegt man nur fuer sich selbst ein
  ownOnly?: boolean;
  editing: WishlistItem | null;
  onSaved: () => Promise<void>;
  onClose: () => void;
}
