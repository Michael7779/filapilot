import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { MAX_ORDER_IMPORT_CHARS, type OrderImportPreview, type OrderImportResult } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import {
  buildImportInput,
  defaultAccessoryChoices,
  defaultImportChoices,
  importReady,
  isValidOrderNumber,
  NEW_WISH,
  type AccessoryChoices,
  type ImportChoices,
  type LineChoice
} from "../lib/orderImport.js";
import { formatEuro } from "../lib/formatEuro.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";
import { WishlistFileDrop } from "./WishlistFileDrop.js";
import { WishlistOrderImportAccessories } from "./WishlistOrderImportAccessories.js";
import { WishlistOrderImportList } from "./WishlistOrderImportList.js";

interface WishlistOrderImportModalProps {
  onClose: () => void;
  onDone: (result: OrderImportResult) => void;
}

// Dialog "Bestellbestaetigung hochladen": liest die .eml des Shops, zeigt die Positionen mit dem Vorschlag, welche Wuensche sie
// erfuellen, und uebernimmt sie in die Bestellliste. Bis "Uebernehmen" wird nichts gespeichert; ESC und "Abbrechen" schliessen.
export function WishlistOrderImportModal({ onClose, onDone }: WishlistOrderImportModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);
  const [preview, setPreview] = useState<OrderImportPreview | null>(null);
  const [choices, setChoices] = useState<ImportChoices>({});
  const [accessoryChoices, setAccessoryChoices] = useState<AccessoryChoices>({});
  const [orderNumber, setOrderNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function handleFile(file: File): Promise<void> {
    setFileName(file.name);
    setError(null);
    setBusy(true);
    try {
      const content = await file.text();
      if (content.length > MAX_ORDER_IMPORT_CHARS) {
        setError(t("wishlist.orderImport.tooBig"));
        return;
      }
      const loaded = await apiRequest<OrderImportPreview>("/wishlist/order-import/preview", { method: "POST", body: JSON.stringify({ content }) });
      setPreview(loaded);
      setChoices(defaultImportChoices(loaded, currentUserId));
      setAccessoryChoices(defaultAccessoryChoices(loaded, currentUserId));
      setOrderNumber(loaded.orderNumber ?? "");
    } catch (err) {
      setPreview(null);
      setError(err instanceof ApiRequestError ? err.message : t("wishlist.orderImport.readFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(submit: FormEvent<HTMLFormElement>): Promise<void> {
    submit.preventDefault();
    if (!preview || !importReady(preview, choices, orderNumber, accessoryChoices)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<OrderImportResult>("/wishlist/order-import", { method: "POST", body: JSON.stringify(buildImportInput(preview, choices, orderNumber, accessoryChoices)) });
      onDone(result);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("wishlist.orderImport.failed"));
    } finally {
      setBusy(false);
    }
  }

  const ready = preview !== null && importReady(preview, choices, orderNumber, accessoryChoices);
  const canCatchUp = preview !== null && preview.alreadyImported && !preview.accessoriesImported && preview.accessoryLines.length > 0;
  const orderDate = preview?.orderedAt ? new Date(`${preview.orderedAt}T12:00:00`).toLocaleDateString(i18n.language) : null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-label={t("wishlist.orderImport.title")}>
      <form onSubmit={(submit) => void handleSubmit(submit)} className="flex max-h-[92vh] w-full max-w-[720px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6">
        <h2 className="text-lg font-bold">{t("wishlist.orderImport.title")}</h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.orderImport.hint")}</p>
        <WishlistFileDrop accept=".eml,message/rfc822" disabled={busy} fileName={fileName} onFile={(file) => void handleFile(file)} />
        {preview && (
          <>
            {preview.alreadyImported && (
              <p className="text-sm text-[var(--color-danger)]">{t(canCatchUp ? "wishlist.orderImport.catchUp" : "wishlist.orderImport.alreadyImported")}</p>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
                {t("wishlist.orderImport.orderNumber")}
                <input value={orderNumber} maxLength={40} onChange={(change) => setOrderNumber(change.target.value)} aria-invalid={!isValidOrderNumber(orderNumber)} className={WISHLIST_INPUT_CLASS} />
              </label>
              <div className="text-xs text-[var(--color-text-muted)]">
                {[orderDate, preview.shippingCents > 0 ? t("wishlist.orderImport.shipping", { price: formatEuro(preview.shippingCents, i18n.language) }) : null, preview.discountCents > 0 ? t("wishlist.orderImport.discount", { price: formatEuro(preview.discountCents, i18n.language) }) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            {preview.lines.length + preview.accessoryLines.length === 0 ? (
              <p className="text-sm text-[var(--color-danger)]">{t("wishlist.orderImport.noLines")}</p>
            ) : (
              <WishlistOrderImportList preview={preview} choices={choices} onChange={(index: number, patch: Partial<LineChoice>) => setChoices((current) => ({ ...current, [index]: { colorName: "", delivery: "", forUserId: "", ...current[index], ...patch } }))} />
            )}
            <WishlistOrderImportAccessories
              preview={preview}
              choices={accessoryChoices}
              onChange={(index, patch) => setAccessoryChoices((current) => ({ ...current, [index]: { target: NEW_WISH, forUserId: "", ...current[index], ...patch } }))}
            />
          </>
        )}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button type="submit" disabled={busy || !ready} className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: "var(--accent)" }}>
            {t("wishlist.orderImport.submit")}
          </button>
        </div>
      </form>
    </div>
  );
}
