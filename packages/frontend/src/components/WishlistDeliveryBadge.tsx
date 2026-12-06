import { useTranslation } from "react-i18next";
import type { WishlistDelivery } from "@filapilot/shared";

interface WishlistDeliveryBadgeProps {
  delivery: WishlistDelivery;
  // true: "egal" als Warnung zeigen (in der Bestellliste muss die Lieferform feststehen); sonst bleibt "egal" unsichtbar
  warnIfAny?: boolean;
}

// Kleine Marke fuer die Lieferform eines Wunsches: Filament mit Spule oder Nachfuellung.
export function WishlistDeliveryBadge({ delivery, warnIfAny = false }: WishlistDeliveryBadgeProps): React.JSX.Element | null {
  const { t } = useTranslation();
  if (delivery === "ANY") {
    return warnIfAny ? (
      <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ backgroundColor: "var(--color-warning-bg)", color: "var(--color-warning)" }}>
        {t("wishlist.delivery.undecided")}
      </span>
    ) : null;
  }
  return (
    <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]">
      {t(`wishlist.delivery.${delivery}`)}
    </span>
  );
}
