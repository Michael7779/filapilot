import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { WishlistChosenDelivery } from "@filapilot/shared";

interface WishlistDeliveryDialogProps {
  // Wie viele Wuensche noch keine Lieferform haben
  count: number;
  onChoose: (delivery: WishlistChosenDelivery) => void;
  onClose: () => void;
}

const BUTTON_CLASS = "rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium";

// Frage vor dem Aufnehmen in die Bestellliste: Spule oder Nachfuellung? ESC und "Abbrechen" legen nichts an.
export function WishlistDeliveryDialog({ count, onChoose, onClose }: WishlistDeliveryDialogProps): React.JSX.Element {
  const { t } = useTranslation();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-label={t("wishlist.delivery.chooseTitle")}>
      <div className="flex w-full max-w-[420px] flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-6">
        <h2 className="text-lg font-bold">{t("wishlist.delivery.chooseTitle")}</h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.delivery.chooseHint", { count })}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onChoose("SPOOL")} className={BUTTON_CLASS}>
            {t("wishlist.delivery.SPOOL")}
          </button>
          <button type="button" onClick={() => onChoose("REFILL")} className={BUTTON_CLASS}>
            {t("wishlist.delivery.REFILL")}
          </button>
          <button type="button" onClick={onClose} className={`${BUTTON_CLASS} text-[var(--color-text-secondary)]`}>
            {t("common.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
