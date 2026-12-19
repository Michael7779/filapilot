import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { WishlistStockPreview, WishlistStockResult } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { todayInput } from "../lib/spoolFields.js";
import { defaultStockChoices, selectedStockEntries, stockSummary, suggestedPurchaseDate, type StockChoices } from "../lib/wishlistStock.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";
import { WishlistStockList } from "./WishlistStockList.js";

interface WishlistStockModalProps {
  onClose: () => void;
  onDone: (result: WishlistStockResult) => void;
  // "Bestellung erledigt": nur diese Wuensche (die bestellten) anbieten und das bewusste Weglassen erlauben
  onlyItemIds?: readonly string[];
  onSkip?: () => void;
}

// Dialog "Spulen im Bestand anlegen": zeigt die Wuensche der Bestellliste, aus denen noch keine Spulen entstanden sind, laesst
// je Wunsch das Lager waehlen und legt sie als ungeoeffnete Spulen an. ESC und "Abbrechen" legen nichts an.
export function WishlistStockModal({ onClose, onDone, onlyItemIds, onSkip }: WishlistStockModalProps): React.JSX.Element {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<WishlistStockPreview | null>(null);
  const [choices, setChoices] = useState<StockChoices>({});
  const [purchasedAt, setPurchasedAt] = useState(todayInput());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Beim Oeffnen festgehalten, damit ein Neuladen der Liste die Auswahl nicht zuruecksetzt
  const [only] = useState(() => (onlyItemIds ? new Set(onlyItemIds) : null));

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    apiRequest<WishlistStockPreview>("/wishlist/stock-preview")
      .then((all) => {
        const loaded = only ? { ...all, entries: all.entries.filter((entry) => only.has(entry.itemId)) } : all;
        setPreview(loaded);
        setChoices(defaultStockChoices(loaded));
        const suggested = suggestedPurchaseDate(loaded.entries);
        if (suggested) {
          setPurchasedAt(suggested);
        }
      })
      .catch((err: unknown) => setError(err instanceof ApiRequestError ? err.message : t("wishlist.stock.loadFailed")));
  }, [t, only]);

  const summary = preview ? stockSummary(preview.entries, choices) : { items: 0, spools: 0 };

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!preview || summary.items === 0) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<WishlistStockResult>("/wishlist/stock", {
        method: "POST",
        body: JSON.stringify({ purchasedAt: purchasedAt || null, entries: selectedStockEntries(preview.entries, choices) })
      });
      onDone(result);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("wishlist.stock.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-label={t("wishlist.stock.title")}>
      <form onSubmit={(event) => void handleSubmit(event)} className="flex w-full max-w-[640px] flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-6">
        <h2 className="text-lg font-bold">{t("wishlist.stock.title")}</h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.stock.hint")}</p>
        {onSkip && <p className="text-sm font-medium">{t("wishlist.complete.stockFirst")}</p>}
        {!preview && !error && <p className="text-sm text-[var(--color-text-secondary)]">{t("common.loading")}</p>}
        {preview && preview.inventories.length === 0 && <p className="text-sm text-[var(--color-danger)]">{t("wishlist.stock.noInventory")}</p>}
        {preview && preview.entries.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.stock.nothing")}</p>}
        {preview && preview.entries.length > 0 && preview.inventories.length > 0 && (
          <>
            <label className="flex flex-col gap-1 self-start text-sm font-medium text-[var(--color-text-secondary)]">
              {t("wishlist.stock.purchasedAt")}
              <input type="date" value={purchasedAt} onChange={(event) => setPurchasedAt(event.target.value)} className={WISHLIST_INPUT_CLASS} />
            </label>
            <WishlistStockList preview={preview} choices={choices} onChoose={(itemId, inventoryId) => setChoices((current) => ({ ...current, [itemId]: inventoryId }))} />
            <p className="text-sm font-medium">{t("wishlist.stock.summary", { spools: summary.spools, items: summary.items })}</p>
          </>
        )}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          {onSkip && (
            <button type="button" onClick={onSkip} disabled={busy} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
              {t("wishlist.complete.skipStock")}
            </button>
          )}
          <button
            type="submit"
            disabled={busy || summary.items === 0}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("wishlist.stock.submit")}
          </button>
        </div>
      </form>
    </div>
  );
}
