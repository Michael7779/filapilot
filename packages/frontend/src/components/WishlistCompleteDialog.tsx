import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import type { CompletionPlan } from "../lib/wishlistCompletion.js";

interface WishlistCompleteDialogProps {
  plan: CompletionPlan;
  // Noch nicht abgeholte Artikel von Gaesten verbundener Installationen
  guests?: { count: number; include: boolean; onInclude: (include: boolean) => void };
  busy: boolean;
  error: string | null;
  onDelete: () => void;
  onKeep: () => void;
  onSaveCsv: () => void;
}

// Letzte Rueckfrage von "Bestellung erledigt": bestellte und abgerechnete Eintraege loeschen? ESC und "Behalten" aendern nichts.
export function WishlistCompleteDialog({ plan, guests, busy, error, onDelete, onKeep, onSaveCsv }: WishlistCompleteDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const count = plan.deleteIds.length;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onKeep();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onKeep]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-label={t("wishlist.complete.title")}>
      <div className="flex max-h-[92vh] w-full max-w-[520px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6">
        <h2 className="text-lg font-bold">{t("wishlist.complete.title")}</h2>
        {count === 0 ? (
          <p className="text-sm">{t("wishlist.complete.nothing")}</p>
        ) : (
          <>
            <p className="text-sm font-medium">{t("wishlist.complete.question", { count })}</p>
            <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.complete.warning")}</p>
          </>
        )}
        {guests && guests.count > 0 && (
          <div className="flex flex-col gap-1 text-sm">
            <p className="text-[var(--color-warning)]">{t("wishlist.complete.guests", { count: guests.count })}</p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={guests.include} onChange={(event) => guests.onInclude(event.target.checked)} />
              {t("wishlist.complete.includeGuests")}
            </label>
          </div>
        )}
        {plan.unstockedIds.length > 0 && <p className="text-sm text-[var(--color-danger)]">{t("wishlist.complete.unstocked", { count: plan.unstockedIds.length })}</p>}
        {plan.openCount > 0 && <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.complete.open", { count: plan.openCount })}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {count > 0 && (
            <button type="button" onClick={onSaveCsv} className="mr-auto rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
              {t("wishlist.settlement.csv")}
            </button>
          )}
          <button type="button" onClick={onKeep} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {count === 0 ? t("common.cancel") : t("wishlist.complete.keep")}
          </button>
          {count > 0 && (
            <button type="button" onClick={onDelete} disabled={busy} className="rounded-lg bg-[var(--color-danger)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
              {t("wishlist.complete.delete")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
