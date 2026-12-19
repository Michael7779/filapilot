import { useTranslation } from "react-i18next";
import type { BambuImportSummary, BambuSyncSummary } from "@filapilot/shared";

interface ResultStepProps {
  syncSummary: BambuSyncSummary | null;
  summary: BambuImportSummary | null;
  onClose: () => void;
}

export function ResultStep({ syncSummary, summary, onClose }: ResultStepProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <>
        {syncSummary && (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              {t("bambu.syncResult", {
                created: syncSummary.created,
                updated: syncSummary.updated,
                archived: syncSummary.archived,
                restored: syncSummary.restored
              })}
            </p>
            {syncSummary.linked > 0 && <p className="text-xs text-[var(--color-text-secondary)]">{t("bambu.linked", { count: syncSummary.linked })}</p>}
            {syncSummary.pending.length > 0 && (
              <p className="text-xs text-[var(--color-text-secondary)]">{t("bambu.syncPending", { count: syncSummary.pending.length })}</p>
            )}
            {syncSummary.archiveBlocked && <p className="text-xs text-[var(--color-danger)]">{t("bambu.syncBlocked")}</p>}
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: "var(--accent)" }}>
                {t("common.close")}
              </button>
            </div>
          </div>
        )}

        {summary && (
          <div className="flex flex-col gap-3">
            <p className="text-sm">{t("bambu.result", { created: summary.created, updated: summary.updated, skipped: summary.skipped })}</p>
            {summary.linked > 0 && <p className="text-xs text-[var(--color-text-secondary)]">{t("bambu.linked", { count: summary.linked })}</p>}
            {(summary.manufacturersCreated > 0 || summary.materialsCreated > 0) && (
              <p className="text-xs text-[var(--color-text-muted)]">
                {t("bambu.createdCatalog", { manufacturers: summary.manufacturersCreated, materials: summary.materialsCreated })}
              </p>
            )}
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: "var(--accent)" }}>
                {t("common.close")}
              </button>
            </div>
          </div>
        )}
    </>
  );
}
