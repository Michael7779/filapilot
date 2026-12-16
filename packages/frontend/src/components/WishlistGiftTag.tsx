import { useTranslation } from "react-i18next";

// Kennzeichnet eine kostenlose Zugabe des Shops
export function WishlistGiftTag(): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ backgroundColor: "var(--color-accent-bg)", color: "var(--accent)" }}>
      {t("wishlist.gift")}
    </span>
  );
}
