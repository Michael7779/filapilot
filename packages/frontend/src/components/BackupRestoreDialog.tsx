import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { RESTORE_CONFIRMATION_WORD, type BackupInfo, type RestoreStatus } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";

export const POLL_INTERVAL_MS = 2000;

export function formatSize(bytes: number, locale: string): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toLocaleString(locale, { maximumFractionDigits: 0 })} KB`;
  }
  return `${(bytes / (1024 * 1024)).toLocaleString(locale, { maximumFractionDigits: 1 })} MB`;
}

export function RestoreDialog({
  backup,
  onClose
}: {
  backup: BackupInfo;
  onClose: () => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [word, setWord] = useState("");
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<RestoreStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finishedWhileLoggedOut, setFinishedWhileLoggedOut] = useState(false);
  const date = new Date(backup.createdAt).toLocaleString(i18n.language);
  // Ohne appVersion (Sicherung vor 0.22.0) keine Warnung - das waere nur eine Vermutung, keine echte Erkenntnis.
  const versionMismatch = backup.appVersion !== null && backup.appVersion !== __APP_VERSION__;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape" && !started) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, started]);

  useEffect(() => {
    if (!started || finishedWhileLoggedOut || status?.state === "done" || status?.state === "failed") {
      return;
    }
    const timer = window.setInterval(() => {
      apiRequest<RestoreStatus>("/settings/backups/restore-status")
        .then(setStatus)
        .catch((err: unknown) => {
          // Nach dem Einspielen stammen die Sitzungen aus der Sicherung - die aktuelle ist dann ungueltig.
          if (err instanceof ApiRequestError && err.code === "UNAUTHORIZED") {
            setFinishedWhileLoggedOut(true);
          }
        });
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [started, finishedWhileLoggedOut, status?.state]);

  async function handleStart(): Promise<void> {
    setError(null);
    try {
      await apiRequest(`/settings/backups/${backup.timestamp}/restore`, {
        method: "POST",
        body: JSON.stringify({ confirmation: RESTORE_CONFIRMATION_WORD })
      });
      setStarted(true);
      setStatus({ state: "running", step: "safety-backup", timestamp: backup.timestamp, message: null });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("backup.restoreFailed"));
    }
  }

  const done = finishedWhileLoggedOut || status?.state === "done";
  const failed = status?.state === "failed";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="flex max-h-[90dvh] w-full max-w-[420px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6">
        <h2 className="text-lg font-bold">{t("backup.restoreTitle")}</h2>

        {!started && (
          <>
            <p className="text-sm">{t("backup.restoreWarning", { date })}</p>
            {versionMismatch && (
              <p className="rounded-lg bg-[var(--color-warning)]/10 p-2 text-sm text-[var(--color-warning)]">
                {t("backup.versionMismatch", { backupVersion: backup.appVersion, currentVersion: __APP_VERSION__ })}
              </p>
            )}
            <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--color-text-secondary)]">
              <li>{t("backup.restoreInfoSafety")}</li>
              <li>{t("backup.restoreInfoLogin")}</li>
              {backup.hasUploads && <li>{t("backup.restoreInfoUploads")}</li>}
            </ul>
            <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
              {t("backup.typeToConfirm", { word: RESTORE_CONFIRMATION_WORD })}
              <input
                type="text"
                value={word}
                onChange={(e) => setWord(e.target.value)}
                autoComplete="off"
                className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]"
              />
            </label>
            {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={word !== RESTORE_CONFIRMATION_WORD}
                onClick={() => void handleStart()}
                className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                style={{ backgroundColor: "var(--color-danger)" }}
              >
                {t("backup.restoreNow")}
              </button>
            </div>
          </>
        )}

        {started && !done && !failed && (
          <>
            <p className="text-sm">{t(`backup.step.${status?.step ?? "safety-backup"}`)}</p>
            <p className="text-xs text-[var(--color-text-muted)]">{t("backup.pleaseWait")}</p>
          </>
        )}

        {done && (
          <>
            <p className="text-sm text-[var(--color-success)]">{t("backup.restoreDone")}</p>
            {status?.message && <p className="text-sm text-[var(--color-warning)]">{status.message}</p>}
            <button
              type="button"
              onClick={() => window.location.assign("/login")}
              className="self-end rounded-lg px-4 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--accent)" }}
            >
              {t("backup.toLogin")}
            </button>
          </>
        )}

        {failed && (
          <>
            <p className="text-sm text-[var(--color-danger)]">{t("backup.restoreFailedUnchanged")}</p>
            {status?.message && (
              <p className="break-words text-xs text-[var(--color-text-secondary)]">{status.message}</p>
            )}
            <button
              type="button"
              onClick={onClose}
              className="self-end rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
            >
              {t("common.close")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
