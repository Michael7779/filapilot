import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { WishlistItem, WishlistStockPreview, WishlistStockResult } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { completionPlan } from "../lib/wishlistCompletion.js";
import { WishlistCompleteDialog } from "./WishlistCompleteDialog.js";
import { WishlistStockModal } from "./WishlistStockModal.js";

export interface WishlistOrderCompletionProps {
  items: readonly WishlistItem[];
  isAdmin: boolean;
  onStocked: (result: WishlistStockResult) => void;
  onCompleted: (deleted: number) => void;
  onSaveCsv: () => void;
}

// "stock": nur Spulen anlegen. "check": erster Schritt von "Bestellung erledigt" (Spulen anlegen oder bewusst nicht).
// "confirm": bestellte Eintraege loeschen?
type Step = "idle" | "stock" | "check" | "confirm";

// Knoepfe der Abrechnung: Spulen im Bestand anlegen und (nur Admins) die Bestellung abschliessen.
export function WishlistOrderCompletion({ items, isAdmin, onStocked, onCompleted, onSaveCsv }: WishlistOrderCompletionProps): React.JSX.Element {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = completionPlan(items);
  const stockable = items.filter((item) => item.kind === "FILAMENT" && item.inOrder && !item.stockedAt).length;
  // Artikel von Gaesten, die sie noch nicht abgeholt haben: die bleiben stehen, ausser man will sie ausdruecklich mit entfernen
  const [guestCount, setGuestCount] = useState(0);
  const [includeGuests, setIncludeGuests] = useState(false);

  useEffect(() => {
    if (step !== "confirm") {
      return;
    }
    setIncludeGuests(false);
    apiRequest<WishlistStockPreview>("/wishlist/stock-preview")
      .then((preview) => setGuestCount(preview.entries.filter((entry) => entry.fromGuest && plan.deleteIds.includes(entry.itemId)).length))
      .catch(() => setGuestCount(0));
    // beim Oeffnen der Rueckfrage
  }, [step]);

  async function deleteOrder(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<{ deleted: number }>("/wishlist/complete-order", { method: "POST", body: JSON.stringify({ itemIds: plan.deleteIds, includeGuests }) });
      setStep("idle");
      onCompleted(result.deleted);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("wishlist.complete.failed"));
    } finally {
      setBusy(false);
    }
  }

  function stocked(result: WishlistStockResult): void {
    setStep(step === "check" ? "confirm" : "idle");
    onStocked(result);
  }

  return (
    <div className="flex flex-wrap gap-2">
      {stockable > 0 && (
        <button type="button" onClick={() => setStep("stock")} className="rounded-lg border px-3 py-1.5 text-sm font-medium" style={{ color: "var(--accent)", borderColor: "var(--accent)" }}>
          {t("wishlist.stock.button", { count: stockable })}
        </button>
      )}
      {isAdmin && (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setStep(plan.unstockedIds.length > 0 ? "check" : "confirm");
          }}
          className="rounded-lg px-3 py-1.5 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {t("wishlist.complete.button")}
        </button>
      )}
      {step === "stock" && <WishlistStockModal onClose={() => setStep("idle")} onDone={stocked} />}
      {step === "check" && <WishlistStockModal onlyItemIds={plan.unstockedIds} onSkip={() => setStep("confirm")} onClose={() => setStep("idle")} onDone={stocked} />}
      {step === "confirm" && (
        <WishlistCompleteDialog guests={{ count: guestCount, include: includeGuests, onInclude: setIncludeGuests }} plan={plan} busy={busy} error={error} onDelete={() => void deleteOrder()} onKeep={() => setStep("idle")} onSaveCsv={onSaveCsv} />
      )}
    </div>
  );
}
