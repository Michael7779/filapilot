import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BAMBU_AUTO_SYNC_OPTIONS, SESSION_EXPIRY_DAY_OPTIONS } from "@filapilot/shared";
import type { Settings, UpdateSettingsInput } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../../lib/api.js";
import { useAuthStore } from "../../stores/useAuthStore.js";
import { SectionCard, Field, inputClass } from "./SettingsParts.js";

export function GeneralSettingsSection({
  settings,
  onSaved
}: {
  settings: Settings;
  onSaved: (settings: Settings) => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  const [photoUploadEnabled, setPhotoUploadEnabled] = useState(settings.photoUploadEnabled);
  const [syncInterval, setSyncInterval] = useState(String(settings.defaultPrinterSyncIntervalSeconds));
  const [backupEnabled, setBackupEnabled] = useState(settings.backupEnabled);
  const [retention, setRetention] = useState(String(settings.backupRetentionCount));
  const [auditMonths, setAuditMonths] = useState(String(settings.auditRetentionMonths));
  const [autoSync, setAutoSync] = useState(String(settings.bambuAutoSyncMinutes));
  const [sessionExpiryDays, setSessionExpiryDays] = useState(String(settings.sessionExpiryDays));
  const [backupFolderPath, setBackupFolderPath] = useState(settings.backupFolderPath);
  const isSuperAdmin = useAuthStore((state) => state.user?.isSuperAdmin === true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const input: UpdateSettingsInput = {
        photoUploadEnabled,
        defaultPrinterSyncIntervalSeconds: Number(syncInterval),
        auditRetentionMonths: Number(auditMonths),
        bambuAutoSyncMinutes: Number(autoSync),
        sessionExpiryDays: Number(sessionExpiryDays),
        // Die Sicherungs-Einstellungen nimmt der Server nur von Super-Admins an.
        ...(isSuperAdmin ? { backupEnabled, backupRetentionCount: Number(retention), backupFolderPath } : {})
      };
      const updated = await apiRequest<Settings>("/settings", {
        method: "PATCH",
        body: JSON.stringify(input)
      });
      onSaved(updated);
      setMessage(t("common.saved"));
    } catch (err) {
      setMessage(err instanceof ApiRequestError ? err.message : t("settings.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title={t("settings.general")}>
      <form onSubmit={(event) => void handleSubmit(event)} className="flex max-w-md flex-col gap-3">
        <label className="flex items-center gap-2 text-sm font-medium text-[var(--color-text-secondary)]">
          <input
            type="checkbox"
            checked={photoUploadEnabled}
            onChange={(event) => setPhotoUploadEnabled(event.target.checked)}
          />
          {t("settings.photoUploadEnabled")}
        </label>
        <Field label={t("settings.syncInterval")}>
          <input
            type="number"
            min={10}
            max={3600}
            value={syncInterval}
            onChange={(event) => setSyncInterval(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t("settings.bambuAutoSync")}>
          <select value={autoSync} onChange={(event) => setAutoSync(event.target.value)} className={inputClass}>
            {BAMBU_AUTO_SYNC_OPTIONS.map((minutes) => (
              <option key={minutes} value={String(minutes)}>
                {minutes === 0 ? t("settings.bambuAutoSyncOff") : t("settings.bambuAutoSyncEvery", { hours: minutes / 60 })}
              </option>
            ))}
          </select>
        </Field>
        <p className="-mt-2 text-xs text-[var(--color-text-muted)]">{t("settings.bambuAutoSyncHint")}</p>
        <Field label={t("settings.sessionExpiry")}>
          <select value={sessionExpiryDays} onChange={(event) => setSessionExpiryDays(event.target.value)} className={inputClass}>
            {SESSION_EXPIRY_DAY_OPTIONS.map((days) => (
              <option key={days} value={String(days)}>
                {t("settings.sessionExpiryDays", { count: days })}
              </option>
            ))}
          </select>
        </Field>
        <p className="-mt-2 text-xs text-[var(--color-text-muted)]">{t("settings.sessionExpiryHint")}</p>
        {isSuperAdmin && (
          <>
            <label className="flex items-center gap-2 text-sm font-medium text-[var(--color-text-secondary)]">
              <input type="checkbox" checked={backupEnabled} onChange={(event) => setBackupEnabled(event.target.checked)} />
              {t("settings.backupEnabled")}
            </label>
            <Field label={t("settings.backupFolderPath")}>
              <input type="text" value={backupFolderPath} onChange={(event) => setBackupFolderPath(event.target.value)} className={inputClass} />
            </Field>
            <p className="-mt-2 text-xs text-[var(--color-text-muted)]">{t("settings.backupFolderHint")}</p>
            <Field label={t("settings.backupRetention")}>
              <input
                type="number"
                min={1}
                max={365}
                value={retention}
                onChange={(event) => setRetention(event.target.value)}
                className={inputClass}
              />
            </Field>
            <p className="-mt-2 text-xs text-[var(--color-text-muted)]">{t("settings.backupRetentionHint")}</p>
          </>
        )}
        <Field label={t("settings.auditRetention")}>
          <input
            type="number"
            min={0}
            max={120}
            value={auditMonths}
            onChange={(event) => setAuditMonths(event.target.value)}
            className={inputClass}
          />
        </Field>
        <p className="-mt-2 text-xs text-[var(--color-text-muted)]">{t("settings.auditRetentionHint")}</p>
        {message && <p className="text-sm text-[var(--color-text-secondary)]">{message}</p>}
        <button
          type="submit"
          disabled={saving}
          className="w-fit rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {t("common.save")}
        </button>
      </form>
    </SectionCard>
  );
}
