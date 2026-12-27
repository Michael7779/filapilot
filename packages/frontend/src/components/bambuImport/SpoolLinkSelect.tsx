import { useTranslation } from "react-i18next";
import type { BambuPreviewRow } from "@filapilot/shared";
import { describeSpoolHint } from "../../lib/spoolHint.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { NEW_SPOOL, UNDECIDED } from "../../lib/syncChoices.js";

interface SpoolLinkSelectProps {
  row: BambuPreviewRow;
  // Alle Wahlen der Vorschau, damit eine Spule nicht zweimal vergeben wird
  links: Record<string, string>;
  onChange: (value: string) => void;
}

// "Welche Spule im Bestand ist diese Cloud-Spule?" - Vorschlaege, weitere unbenutzte Spulen oder neu anlegen.
export function SpoolLinkSelect({ row, links, onChange }: SpoolLinkSelectProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const isTaken = (spoolId: string): boolean => Object.entries(links).some(([cloudId, value]) => cloudId !== row.cloudId && value === spoolId);
  const suggestions = row.candidates.map((candidate) => ({
    spoolId: candidate.spoolId,
    label: [candidate.label, describeSpoolHint(t, i18n.language, candidate)].filter(Boolean).join(" · ")
  }));
  const groups = [
    { name: t("bambu.suggestions"), options: suggestions },
    { name: t("bambu.otherSpools"), options: row.others }
  ];
  return (
    <label className="flex min-w-0 flex-col gap-1 px-3 pb-2 pl-10 text-xs text-[var(--color-text-secondary)]">
      {t("bambu.whichSpool")}
      <select
        value={links[row.cloudId] ?? UNDECIDED}
        onChange={(event) => onChange(event.target.value)}
        className="w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-white px-2 py-1.5 text-sm"
      >
        <option value={UNDECIDED} disabled>
          {t("bambu.questions.choose")}
        </option>
        <option value={NEW_SPOOL}>{t("bambu.createNewSpool")}</option>
        {groups
          .filter((group) => group.options.length > 0)
          .map((group) => (
            <optgroup key={group.name} label={group.name}>
              {sortAlphabetically(group.options, (option) => option.label, i18n.language).map((option) => (
                <option key={option.spoolId} value={option.spoolId} disabled={isTaken(option.spoolId)}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ))}
      </select>
    </label>
  );
}
