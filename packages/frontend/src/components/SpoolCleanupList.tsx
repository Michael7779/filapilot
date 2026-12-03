import { useTranslation } from "react-i18next";
import { wasInStockBefore, type CleanupCandidate, type CleanupRow } from "@filapilot/shared";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { describeSpoolHint, formatDay } from "../lib/spoolHint.js";

interface SpoolCleanupListProps {
  rows: CleanupRow[];
  // Cloud-Spulen-ID -> gewaehlte ungeoeffnete Spule ("" oder fehlend = nicht zusammenfuehren)
  choices: Record<string, string>;
  onChoose: (cloudSpoolId: string, targetSpoolId: string) => void;
}

const swatch = (color: string | null): React.JSX.Element => (
  <span className="h-4 w-4 shrink-0 rounded-full border border-[var(--color-border)]" style={{ backgroundColor: color ?? "#cccccc" }} aria-hidden="true" />
);

// Je Cloud-Spule eine Auswahl, zu welcher ungeoeffneten Spule sie gehoert. Eine schon in einer anderen Zeile gewaehlte Spule wird
// nicht noch einmal angeboten.
export function SpoolCleanupList({ rows, choices, onChoose }: SpoolCleanupListProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const label = (candidate: CleanupCandidate): string =>
    [
      candidate.colorName,
      candidate.closeColor ? t("cleanup.sameColor") : null,
      describeSpoolHint(t, i18n.language, candidate),
      t("cleanup.added", { date: formatDay(candidate.createdAt, i18n.language) })
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <ul className="flex flex-col gap-3">
      {rows.map(({ cloud, candidates }) => {
        const chosen = choices[cloud.spoolId] ?? "";
        const taken = new Set(Object.entries(choices).flatMap(([other, value]) => (other !== cloud.spoolId && value ? [value] : [])));
        const free = candidates.filter((candidate) => !taken.has(candidate.spoolId));
        const picked = candidates.find((candidate) => candidate.spoolId === chosen);
        const pickedLater = picked !== undefined && !wasInStockBefore(picked, cloud);
        const noneBefore = !candidates.some((candidate) => wasInStockBefore(candidate, cloud));
        return (
          <li key={cloud.spoolId} className="flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              {swatch(cloud.colorHex)}
              {cloud.label}
            </div>
            <p className="text-xs text-[var(--color-text-muted)]">
              {t("cleanup.cloudLine", { date: formatDay(cloud.createdAt, i18n.language), remaining: cloud.remainingWeightG, total: cloud.initialWeightG })}
              {cloud.location ? ` · ${cloud.location}` : ""}
            </p>
            <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
              {t("cleanup.belongsTo")}
              <select
                value={chosen}
                onChange={(event) => onChoose(cloud.spoolId, event.target.value)}
                className="w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]"
              >
                <option value="">{t("cleanup.keep")}</option>
                {sortAlphabetically(free, label, i18n.language).map((candidate) => (
                  <option key={candidate.spoolId} value={candidate.spoolId}>
                    {label(candidate)}
                  </option>
                ))}
              </select>
            </label>
            {/* Die geschlossene Auswahl schneidet lange Beschriftungen ab (vor allem am Handy): darunter steht die ganze. */}
            {picked && <p className="text-xs text-[var(--color-text-secondary)]">{label(picked)}</p>}
            {pickedLater && <p className="text-xs font-medium text-[var(--color-danger)]">{t("cleanup.pickedLater")}</p>}
            {!pickedLater && noneBefore && <p className="text-xs text-[var(--color-text-muted)]">{t("cleanup.noneBefore")}</p>}
          </li>
        );
      })}
    </ul>
  );
}
