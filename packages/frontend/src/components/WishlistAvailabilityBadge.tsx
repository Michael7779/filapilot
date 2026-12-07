import { useTranslation } from "react-i18next";
import type { WishlistAvailability } from "@filapilot/shared";

interface WishlistAvailabilityBadgeProps {
  availability: WishlistAvailability;
  // Produktseite im Bambu-Shop; mit Adresse wird die Marke zum Link (in neuem Tab)
  href?: string | null;
}

// Kleine Marke: im Bambu-Shop lieferbar, ausverkauft oder dort nicht gefunden. Ohne Angabe (unbekannt) bleibt sie unsichtbar.
export function WishlistAvailabilityBadge({ availability, href }: WishlistAvailabilityBadgeProps): React.JSX.Element | null {
  const { t } = useTranslation();
  if (availability === "UNKNOWN") {
    return null;
  }
  const style =
    availability === "IN_STOCK"
      ? { backgroundColor: "var(--color-accent-bg)", color: "var(--color-success)" }
      : { backgroundColor: "var(--color-warning-bg)", color: "var(--color-warning)" };
  const label = t(`wishlist.availability.${availability}`);
  if (!href) {
    return (
      <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={style}>
        {label}
      </span>
    );
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={t("wishlist.availability.openShop")}
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium underline-offset-2 hover:underline"
      style={style}
    >
      {label}
      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 4h6v6" />
        <path d="M20 4l-9 9" />
        <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
      </svg>
      <span className="sr-only">{t("wishlist.availability.openShop")}</span>
    </a>
  );
}
