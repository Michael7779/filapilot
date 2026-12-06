import { useTranslation } from "react-i18next";
import type { WishlistAvailability } from "@filapilot/shared";

interface WishlistAvailabilityBadgeProps {
  availability: WishlistAvailability;
}

// Kleine Marke: im Bambu-Shop lieferbar, ausverkauft oder dort nicht gefunden. Ohne Angabe (unbekannt) bleibt sie unsichtbar.
export function WishlistAvailabilityBadge({ availability }: WishlistAvailabilityBadgeProps): React.JSX.Element | null {
  const { t } = useTranslation();
  if (availability === "UNKNOWN") {
    return null;
  }
  const style =
    availability === "IN_STOCK"
      ? { backgroundColor: "var(--color-accent-bg)", color: "var(--color-success)" }
      : { backgroundColor: "var(--color-warning-bg)", color: "var(--color-warning)" };
  return (
    <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={style}>
      {t(`wishlist.availability.${availability}`)}
    </span>
  );
}
