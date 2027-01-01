import { useTranslation } from "react-i18next";
import type { BambuConnectionInfo } from "@filapilot/shared";

// Hinweiszeile auf der Spulen-Seite: wann zuletzt mit der Bambu-Cloud abgeglichen wurde, ob automatisch, und ein evtl. Fehler.
interface BambuSyncStatusProps {
  info: BambuConnectionInfo;
  // Nur wer Spulen bearbeiten darf (canAssign), bekommt den Knopf zum Beantworten der offenen Fragen
  onAssignPending?: () => void;
  canAssign?: boolean;
  busy?: boolean;
  // Oeffnet den Bambu-Dialog (neu anmelden, trennen, Spulen auswaehlen); fehlt, wenn das Konto ihn nicht oeffnen darf
  onManage?: (() => void) | undefined;
}

export function BambuSyncStatus({ info, onAssignPending, canAssign = false, busy = false, onManage }: BambuSyncStatusProps): React.JSX.Element | null {
  const { t, i18n } = useTranslation();
  if (info.expired) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-danger)]">
        <span>{onManage ? t("bambu.status.expired") : t("bambu.status.expiredOther")}</span>
        {onManage && (
          <button type="button" onClick={onManage} className="font-semibold" style={{ color: "var(--accent)" }}>
            {t("bambu.reconnect")}
          </button>
        )}
      </p>
    );
  }
  if (!info.connected) {
    return null;
  }
  const format = (value: string): string => new Date(value).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const hours = info.autoSyncMinutes / 60;
  return (
    <div className="flex flex-col gap-0.5 text-xs text-[var(--color-text-muted)]">
      <span>
        {info.lastSyncAt
          ? t("bambu.status.last", { date: format(info.lastSyncAt), how: info.lastSyncAuto ? t("bambu.status.auto") : t("bambu.status.manual") })
          : t("bambu.status.never")}
        {info.autoSyncMinutes > 0 ? ` · ${t("bambu.status.interval", { hours })}` : ` · ${t("bambu.status.autoOff")}`}
        {onManage && (
          <>
            {" · "}
            <button type="button" onClick={onManage} className="font-semibold" style={{ color: "var(--accent)" }}>
              {t("bambu.status.manage")}
            </button>
          </>
        )}
      </span>
      {info.lastSyncError && (
        <span className="text-[var(--color-danger)]">
          {t("bambu.status.failed", { date: info.lastAttemptAt ? format(info.lastAttemptAt) : "", reason: info.lastSyncError })}
        </span>
      )}
      {info.pendingSpools > 0 && (
        <span className="flex flex-wrap items-center gap-2 text-[var(--color-text-secondary)]">
          {t("bambu.status.pending", { count: info.pendingSpools })}
          {canAssign && onAssignPending && (
            <button type="button" disabled={busy} onClick={onAssignPending} className="font-semibold disabled:opacity-60" style={{ color: "var(--accent)" }}>
              {t("bambu.status.assignNow")}
            </button>
          )}
        </span>
      )}
    </div>
  );
}
