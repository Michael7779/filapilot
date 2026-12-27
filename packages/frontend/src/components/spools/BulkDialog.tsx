import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { apiRequest, ApiRequestError } from "../../lib/api.js";
import type { BulkEditChanges, BulkEditSpoolsResult } from "@filapilot/shared";

interface BulkDialogProps {
  title: string;
  inventoryId: string;
  spoolIds: string[];
  // null = noch nichts (Gueltiges) eingegeben
  changes: BulkEditChanges | null;
  overwrite: boolean;
  // Wie viele Spulen sich wirklich aendern wuerden
  affected: number;
  onClose: () => void;
  onSaved: (updated: number) => void;
  children: React.ReactNode;
}

// Rahmen der Dialoge "Notiz" und "Angaben": zeigt, wie viele Spulen sich aendern, und speichert die Sammelaenderung.
export function BulkDialog({ title, inventoryId, spoolIds, changes, overwrite, affected, onClose, onSaved, children }: BulkDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<BulkEditSpoolsResult>("/spools/bulk", { method: "PATCH", body: JSON.stringify({ inventoryId, spoolIds, changes, overwrite }) });
      onSaved(result.updated);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("massEdit.failed"));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(event) => void handleSubmit(event)}
        className="flex max-h-[90dvh] w-full max-w-[460px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 className="text-lg font-bold">{title}</h2>
        {children}
        {changes && <p className="text-sm text-[var(--color-text-secondary)]">{t("massEdit.willChange", { count: affected })}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button type="submit" disabled={busy || affected === 0} className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: "var(--accent)" }}>
            {busy ? t("common.loading") : t("massEdit.apply")}
          </button>
        </div>
      </form>
    </div>
  );
}
