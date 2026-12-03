import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { preselectDuplicates, type CleanupOverview, type CleanupResult, type CleanupRow } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { SpoolCleanupList } from "./SpoolCleanupList.js";

interface SpoolCleanupModalProps {
  inventoryId: string;
  onClose: () => void;
  // Nach dem Zusammenfuehren, damit die Spulenliste neu geladen wird
  onChanged: () => void;
}

function sameColorChoices(rows: CleanupRow[]): Record<string, string> {
  const preselected = preselectDuplicates(rows.map((row) => ({ key: row.cloud.spoolId, options: row.candidates })));
  return Object.fromEntries([...preselected].flatMap(([key, choice]) => (choice.kind === "spool" ? [[key, choice.spoolId]] : [])));
}

const secondary = "rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium disabled:opacity-60";

export function SpoolCleanupModal({ inventoryId, onClose, onChanged }: SpoolCleanupModalProps): React.JSX.Element {
  const { t } = useTranslation();
  const path = `/inventories/${inventoryId}/cleanup`;
  const [rows, setRows] = useState<CleanupRow[] | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fail = useCallback((err: unknown): void => setError(err instanceof ApiRequestError ? err.message : t("cleanup.failed")), [t]);

  const load = useCallback(async (): Promise<void> => {
    try {
      setRows((await apiRequest<CleanupOverview>(path)).rows);
      setChoices({});
    } catch (err) {
      fail(err);
    }
  }, [path, fail]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  const merges = Object.entries(choices).flatMap(([cloudSpoolId, targetSpoolId]) => (targetSpoolId ? [{ cloudSpoolId, targetSpoolId }] : []));

  async function handleApply(): Promise<void> {
    if (!window.confirm(t("cleanup.confirm", { count: merges.length }))) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await apiRequest<CleanupResult>(path, { method: "POST", body: JSON.stringify({ merges }) });
      setMessage(t("cleanup.done", { count: result.merged }));
      onChanged();
    } catch (err) {
      fail(err);
    }
    // Auch nach einem Fehler neu laden: die Liste kann veraltet sein.
    await load();
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="spool-cleanup-title"
        className="flex max-h-[90dvh] w-full max-w-[640px] flex-col gap-4 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 id="spool-cleanup-title" className="text-lg font-bold">
          {t("cleanup.title")}
        </h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("cleanup.intro")}</p>
        <p className="text-xs text-[var(--color-text-muted)]">{t("cleanup.backupHint")}</p>
        {message && <p className="text-sm font-medium">{message}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        {rows === null && !error && <p className="text-sm text-[var(--color-text-secondary)]">{t("common.loading")}</p>}
        {rows?.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">{t("cleanup.empty")}</p>}
        {rows && rows.length > 0 && (
          <>
            <button type="button" disabled={busy} onClick={() => setChoices(sameColorChoices(rows))} className={`${secondary} w-fit`}>
              {t("cleanup.preselect")}
            </button>
            <SpoolCleanupList rows={rows} choices={choices} onChoose={(cloud, target) => setChoices((current) => ({ ...current, [cloud]: target }))} />
            <p className="text-sm text-[var(--color-text-secondary)]">{t("cleanup.selected", { count: merges.length })}</p>
          </>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={secondary}>
            {t("common.close")}
          </button>
          <button
            type="button"
            disabled={busy || merges.length === 0}
            onClick={() => void handleApply()}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {busy ? t("common.loading") : t("cleanup.apply")}
          </button>
        </div>
      </div>
    </div>
  );
}
