import { useTranslation } from "react-i18next";
import { MAX_BULK_EDIT_SPOOLS, type BulkSpoolStateAction } from "@filapilot/shared";
import type { SelectionSummary } from "../../lib/spoolSelection.js";

interface SpoolSelectionBarProps {
  summary: SelectionSummary;
  // Spulen, die der aktuelle Filter zeigt (ueber alle Seiten und beide Tabs)
  filteredCount: number;
  busy: boolean;
  onSelectFiltered: () => void;
  onClear: () => void;
  onMove: () => void;
  onNote: () => void;
  onDetails: () => void;
  onWishlist: () => void;
  onState: (action: BulkSpoolStateAction) => void;
}

const BUTTON = "rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-sm font-medium disabled:opacity-50";

// Leiste am unteren Rand, solange etwas markiert ist.
export function SpoolSelectionBar(props: SpoolSelectionBarProps): React.JSX.Element | null {
  const { t } = useTranslation();
  const { summary, filteredCount, busy } = props;
  const count = summary.chosen.length;
  if (count === 0) {
    return null;
  }
  const blocked = busy || count > MAX_BULK_EDIT_SPOOLS;
  const action = (label: string, run: () => void, disabled = false): React.JSX.Element => (
    <button type="button" disabled={blocked || disabled} onClick={run} className={BUTTON}>
      {label}
    </button>
  );
  return (
    <div role="region" aria-label={t("spools.select.bar")} className="sticky bottom-3 z-30 flex flex-col gap-2 rounded-xl border border-[var(--accent)] bg-white p-3 shadow-lg">
      <p className="text-sm font-semibold">
        {t("spools.select.count", { count })}
        {summary.hidden > 0 && <span className="font-normal text-[var(--color-text-secondary)]"> · {t("spools.select.hidden", { count: summary.hidden })}</span>}
      </p>
      {count > MAX_BULK_EDIT_SPOOLS && <p className="text-sm text-[var(--color-danger)]">{t("massEdit.tooMany", { count: MAX_BULK_EDIT_SPOOLS })}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {action(t("spools.select.move"), props.onMove)}
        {action(t("spools.select.note"), props.onNote)}
        {action(t("spools.select.details"), props.onDetails)}
        {action(t("spools.select.wishlist"), props.onWishlist)}
        {action(t("spools.select.opened"), () => props.onState("markOpened"), summary.openable.length === 0)}
        {action(t("spools.archive"), () => props.onState("archive"), summary.archivable.length === 0)}
        {summary.restorable.length > 0 && action(t("spools.unarchive"), () => props.onState("unarchive"))}
        <span className="flex flex-wrap gap-3 sm:ml-auto">
          {count < filteredCount && (
            <button type="button" onClick={props.onSelectFiltered} className="text-sm font-medium text-[var(--accent)]">
              {t("spools.select.allFiltered", { count: filteredCount })}
            </button>
          )}
          <button type="button" onClick={props.onClear} className="text-sm font-medium text-[var(--color-text-secondary)]">
            {t("spools.select.clear")}
          </button>
        </span>
      </div>
    </div>
  );
}
