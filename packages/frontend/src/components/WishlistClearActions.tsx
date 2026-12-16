import { useTranslation } from "react-i18next";

interface WishlistClearActionsProps {
  isAdmin: boolean;
  total: number;
  done: number;
  onClearDone: () => void;
  onClearAll: () => void;
}

// Aufraeumen der Wunschliste: erledigte entfernen (alle) bzw. die ganze Liste leeren (nur Admins). Beides fragt nach.
export function WishlistClearActions({ isAdmin, total, done, onClearDone, onClearAll }: WishlistClearActionsProps): React.JSX.Element | null {
  const { t } = useTranslation();
  if (done === 0 && !(isAdmin && total > 0)) {
    return null;
  }
  const confirmed = (message: string, action: () => void): void => {
    if (window.confirm(message)) {
      action();
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {done > 0 && (
        <button type="button" onClick={() => confirmed(t("wishlist.confirmClearDone"), onClearDone)} className="text-sm font-medium" style={{ color: "var(--accent)" }}>
          {t("wishlist.clearDone", { count: done })}
        </button>
      )}
      {isAdmin && total > 0 && (
        <button type="button" onClick={() => confirmed(t("wishlist.confirmClearAll", { count: total }), onClearAll)} className="text-sm font-medium text-[var(--color-danger)]">
          {t("wishlist.clearAll")}
        </button>
      )}
    </div>
  );
}
