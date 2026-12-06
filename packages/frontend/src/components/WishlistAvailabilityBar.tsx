import { useTranslation } from "react-i18next";
import type { BambuShopState } from "@filapilot/shared";

interface WishlistAvailabilityBarProps {
  state: BambuShopState | null;
  busy: boolean;
  // Wuensche mit festgelegter Lieferform, die lieferbar sind (gehen direkt in die Bestellliste)
  readyCount: number;
  // Lieferbare Wuensche, bei denen die Lieferform noch offen ist
  undecidedCount: number;
  onCheck: () => void;
  onTakeOver: () => void;
}

// Leiste ueber der Wunschliste: Lieferbarkeit im Bambu-Shop pruefen und alle lieferbaren Wuensche in die Bestellliste uebernehmen.
export function WishlistAvailabilityBar({ state, busy, readyCount, undecidedCount, onCheck, onTakeOver }: WishlistAvailabilityBarProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const checkedAt = state?.checkedAt ? new Date(state.checkedAt).toLocaleString(i18n.language) : null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--color-border)] bg-white p-3">
      <div className="min-w-48 flex-1">
        <div className="text-sm font-medium">{t("wishlist.availability.title")}</div>
        <div className="text-xs text-[var(--color-text-muted)]">
          {checkedAt ? t("wishlist.availability.checkedAt", { date: checkedAt }) : t("wishlist.availability.neverChecked")}
        </div>
        {undecidedCount > 0 && <div className="text-xs text-[var(--color-warning)]">{t("wishlist.availability.undecided", { count: undecidedCount })}</div>}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onCheck}
        className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm font-medium disabled:opacity-50"
      >
        {busy ? t("wishlist.availability.checking") : t("wishlist.availability.check")}
      </button>
      <button
        type="button"
        disabled={busy || readyCount === 0}
        onClick={onTakeOver}
        className="rounded-lg px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        style={{ backgroundColor: "var(--accent)" }}
      >
        {t("wishlist.availability.takeOver", { count: readyCount })}
      </button>
    </div>
  );
}
