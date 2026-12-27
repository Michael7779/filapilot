import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { PrinterPublic } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { shareOptions } from "../lib/shareOptions.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";

interface PrinterShareModalProps {
  printer: PrinterPublic;
  onClose: () => void;
  onSaved: () => void;
}

// Den Drucker mit anderen Lagern teilen - der Server verlangt Besitzer-Rechte im Drucker-Lager und in jedem neuen Lager.
export function PrinterShareModal({ printer, onClose, onSaved }: PrinterShareModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const inventories = useInventoryStore((state) => state.inventories);
  const options = shareOptions(printer, inventories, i18n.language);
  // Mitnutzende Lager, die man selbst nicht sieht, bleiben in der Auswahl und damit unveraendert.
  const [chosen, setChosen] = useState<string[]>(printer.sharedInventoryIds);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const removing = printer.sharedInventoryIds.some((id) => !chosen.includes(id));

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function toggle(id: string, checked: boolean): void {
    setChosen((current) => (checked ? [...current, id] : current.filter((other) => other !== id)));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiRequest<PrinterPublic>(`/printers/${printer.id}/shares`, { method: "PUT", body: JSON.stringify({ inventoryIds: chosen }) });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("printers.shareFailed"));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="flex max-h-[90dvh] w-full max-w-[420px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 className="text-lg font-bold">{t("printers.shareTitle", { name: printer.name })}</h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("printers.shareHint", { home: printer.inventoryName })}</p>
        {options.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">{t("printers.shareNone")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {options.map((inventory) => (
              <label key={inventory.id} className="flex cursor-pointer items-center gap-3 text-sm font-medium">
                <input type="checkbox" checked={chosen.includes(inventory.id)} onChange={(event) => toggle(inventory.id, event.target.checked)} />
                {inventory.name}
              </label>
            ))}
          </div>
        )}
        {removing && <p className="text-sm text-[var(--color-warning)]">{t("printers.shareRemoveHint")}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy || options.length === 0}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
