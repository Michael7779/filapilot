import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { Inventory, MoveSpoolsResult, SpoolWithRelations } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { moveTargets } from "../lib/moveTargets.js";

export interface SpoolMoveModalProps {
  spools: readonly SpoolWithRelations[];
  // Lager, in dem die Spulen jetzt liegen
  sourceId: string;
  inventories: readonly Inventory[];
  onClose: () => void;
  onMoved: (count: number, targetName: string) => void;
}

// Eine oder mehrere Spulen (ungeoeffnet oder benutzt) in ein anderes Lager verschieben.
export function SpoolMoveModal({ spools, sourceId, inventories, onClose, onMoved }: SpoolMoveModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const targets = moveTargets(inventories, sourceId, i18n.language);
  const [targetId, setTargetId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      const result = await apiRequest<MoveSpoolsResult>("/spools/move", {
        method: "POST",
        body: JSON.stringify({ inventoryId: sourceId, targetInventoryId: targetId, spoolIds: spools.map((spool) => spool.id) })
      });
      onMoved(result.moved, targets.find((entry) => entry.id === targetId)?.name ?? "");
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("spools.move.failed"));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={t("spools.move.title")}
        onSubmit={(event) => void handleSubmit(event)}
        className="flex max-h-[90dvh] w-full max-w-[420px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 className="text-lg font-bold">{t("spools.move.title")}</h2>
        <p className="text-sm text-[var(--color-text-secondary)]">
          {t("spools.move.hint", { count: spools.length })} {t("spools.move.amsNote")}
        </p>
        {targets.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">{t("inventory.moveNoTarget")}</p>
        ) : (
          <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
            {t("inventory.moveTarget")}
            <select
              value={targetId}
              onChange={(event) => setTargetId(event.target.value)}
              className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]"
            >
              <option value="">{t("inventory.movePick")}</option>
              {targets.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy || !targetId}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("inventory.moveConfirm")}
          </button>
        </div>
      </form>
    </div>
  );
}
