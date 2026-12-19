import { useCallback, useEffect, useState } from "react";
import { BackupUploadButton } from "./BackupUploadButton.js";
import { useTranslation } from "react-i18next";
import { type BackupInfo } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { formatSize, RestoreDialog } from "./BackupRestoreDialog.js";

function BackupTable({
  backups,
  onRestore
}: {
  backups: BackupInfo[] | null;
  onRestore: (backup: BackupInfo) => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation();
  // Herunterladen und Einspielen erlaubt der Server nur Super-Admins.
  const isSuperAdmin = useAuthStore((state) => state.user?.isSuperAdmin === true);
  if (backups === null) {
    return <p className="text-sm text-[var(--color-text-secondary)]">{t("common.loading")}</p>;
  }
  if (backups.length === 0) {
    return <p className="text-sm text-[var(--color-text-secondary)]">{t("backup.none")}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-left text-sm">
        <thead>
          <tr className="text-xs uppercase text-[var(--color-text-muted)]">
            <th className="pb-2 font-medium">{t("backup.createdAt")}</th>
            <th className="pb-2 font-medium">{t("backup.contents")}</th>
            <th className="pb-2 font-medium">{t("backup.version")}</th>
            <th className="pb-2 text-right font-medium">{t("backup.size")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {backups.map((backup) => (
            <tr key={backup.timestamp} className="border-t border-[var(--color-border)]">
              <td className="py-2.5">{new Date(backup.createdAt).toLocaleString(i18n.language)}</td>
              <td className="py-2.5 text-[var(--color-text-secondary)]">
                {backup.hasUploads ? t("backup.contentsWithUploads") : t("backup.contentsDatabase")}
              </td>
              <td className="py-2.5 text-[var(--color-text-secondary)]">{backup.appVersion ? `v${backup.appVersion}` : t("backup.versionUnknown")}</td>
              <td className="py-2.5 text-right">{formatSize(backup.sizeBytes, i18n.language)}</td>
              <td className="py-2.5">
                <div className={isSuperAdmin ? "flex justify-end gap-3 text-xs font-medium" : "hidden"}>
                  <a
                    href={`/api/settings/backups/${backup.timestamp}/download`}
                    download
                    style={{ color: "var(--accent)" }}
                  >
                    {t("backup.download")}
                  </a>
                  <button
                    type="button"
                    onClick={() => onRestore(backup)}
                    style={{ color: "var(--accent)" }}
                  >
                    {t("backup.restore")}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BackupManager(): React.JSX.Element {
  const { t } = useTranslation();
  const [backups, setBackups] = useState<BackupInfo[] | null>(null);
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<BackupInfo | null>(null);
  const isSuperAdmin = useAuthStore((state) => state.user?.isSuperAdmin === true);

  const load = useCallback(async () => {
    try {
      setBackups(await apiRequest<BackupInfo[]>("/settings/backups"));
    } catch (err) {
      setMessage(err instanceof ApiRequestError ? err.message : t("backup.loadFailed"));
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleBackup(): Promise<void> {
    setRunning(true);
    setMessage(null);
    try {
      const result = await apiRequest<{ timestamp: string }>("/settings/backup", { method: "POST" });
      setMessage(t("settings.backupDone", { timestamp: result.timestamp }));
      await load();
    } catch (err) {
      setMessage(err instanceof ApiRequestError ? err.message : t("settings.backupFailed"));
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5">
        <h3 className="text-sm font-bold">{t("settings.backup")}</h3>
        <p className="text-xs text-[var(--color-text-muted)]">{t("settings.backupExplanation")}</p>
        <button
          type="button"
          disabled={running}
          onClick={() => void handleBackup()}
          className="w-fit rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium disabled:opacity-60"
        >
          {t("settings.backupNow")}
        </button>
        {message && <p className="text-sm text-[var(--color-text-secondary)]">{message}</p>}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">{t("backup.existing")}</h3>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium"
          >
            {t("backup.refresh")}
          </button>
        </div>
        <p className="text-xs text-[var(--color-text-muted)]">{t("backup.existingHint")}</p>
        <BackupTable backups={backups} onRestore={setRestoring} />
        {isSuperAdmin && <BackupUploadButton onUploaded={() => void load()} />}
        <p className="text-xs text-[var(--color-text-muted)]">{t(isSuperAdmin ? "backup.uploadHint" : "backup.superAdminOnly")}</p>
      </div>

      {restoring && <RestoreDialog backup={restoring} onClose={() => setRestoring(null)} />}
    </>
  );
}
