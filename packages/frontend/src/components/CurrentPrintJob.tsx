import { useTranslation } from "react-i18next";
import type { PrinterLiveStatus } from "@filapilot/shared";
import { splitDuration } from "../lib/splitDuration.js";

interface CurrentPrintJobProps {
  status: PrinterLiveStatus | undefined;
  // Nur fuer Tests: Bezugszeit fuer das voraussichtliche Ende
  now?: Date;
}

// Der laufende (oder pausierte) Druck, aktuell gehalten ueber den Live-Status des Druckers.
export function CurrentPrintJob({ status, now = new Date() }: CurrentPrintJobProps): React.JSX.Element | null {
  const { t, i18n } = useTranslation();
  const paused = status?.printState === "paused";
  if (!status?.connected || !(status.printing || paused)) {
    return null;
  }

  const remaining = status.remainingSeconds !== null && status.remainingSeconds > 0 ? status.remainingSeconds : null;
  const duration = remaining === null ? null : splitDuration(remaining);
  const layers = status.layers ?? null;
  const end = remaining === null || paused ? null : new Date(now.getTime() + remaining * 1000);
  const endText = end?.toLocaleString(i18n.language, {
    ...(end.toDateString() !== now.toDateString() && { weekday: "short" }),
    hour: "2-digit",
    minute: "2-digit"
  });

  return (
    <div className="mb-2">
      <div className="mb-1 flex items-end justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-[var(--color-text-secondary)]">
          {status.currentJobName || t("printers.printing")}
        </span>
        {status.progressPercent !== null && <span className="shrink-0 text-2xl font-bold">{Math.round(status.progressPercent)} %</span>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--color-bg)]">
        <div className="h-full rounded-full" style={{ width: `${status.progressPercent ?? 0}%`, backgroundColor: "var(--accent)" }} />
      </div>
      {(paused || layers || duration) && (
        <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-[var(--color-text-muted)]">
          {paused && <span className="font-medium text-[var(--color-text-secondary)]">{t("printers.job.paused")}</span>}
          {layers && <span>{t("printers.job.layer", layers)}</span>}
          {duration && (
            <span className="font-semibold text-[var(--color-text-primary)]">
              {duration.hours > 0 ? t("printers.job.remainingHours", duration) : t("printers.job.remainingMinutes", duration)}
            </span>
          )}
          {endText && <span>{t("printers.job.endsAt", { time: endText })}</span>}
        </div>
      )}
    </div>
  );
}
