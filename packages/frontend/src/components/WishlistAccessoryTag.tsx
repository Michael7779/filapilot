import { useTranslation } from "react-i18next";
import { isSafeShopUrl } from "@filapilot/shared";

// Kennzeichnet Zubehoer in den Listen und fuehrt zur Produktseite (nur https, in neuem Tab).
export function WishlistAccessoryTag({ shopUrl }: { shopUrl: string | null }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <span className="rounded-full border border-[var(--color-border)] px-2 py-0.5 text-xs font-medium text-[var(--color-text-secondary)]">
        {t("wishlist.accessory.badge")}
      </span>
      {shopUrl && isSafeShopUrl(shopUrl) && (
        <a href={shopUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium underline" style={{ color: "var(--accent)" }}>
          {t("wishlist.accessory.openLink")}
        </a>
      )}
    </>
  );
}
