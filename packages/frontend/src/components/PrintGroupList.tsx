import { useTranslation } from "react-i18next";
import type { PrintGroup } from "../lib/groupPrintJobs.js";
import { formatEuro } from "../lib/formatEuro.js";

export function PrintGroupList({ groups }: { groups: PrintGroup[] }): React.JSX.Element {
  const { t, i18n } = useTranslation();
  if (groups.length === 0) {
    return <p className="text-xs text-[var(--color-text-muted)]">{t("printers.job.empty")}</p>;
  }
  const date = (value: Date): string => value.toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  return (
    <ul className="flex flex-col">
      {groups.map((group) => (
        <li key={group.key} className="flex justify-between gap-3 border-t border-[var(--color-border)] py-1.5 text-xs first:border-t-0">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium" title={group.name}>
              {group.name}
            </span>
            {!group.succeeded && <span className="mr-1 font-medium text-[var(--color-danger)]">{t("stats.jobs.failed")}</span>}
            <span className="text-[var(--color-text-muted)]">
              {date(group.startedAt)} · {group.spoolLabels.join(", ")}
            </span>
          </span>
          <span className="shrink-0 text-right text-[var(--color-text-secondary)]">
            {group.filamentUsedG} g
            {group.costCents !== null && (
              <>
                <br />
                {formatEuro(group.costCents, i18n.language)}
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
