import { useTranslation } from "react-i18next";
import { materialTypeOf, type SpoolWithRelations } from "@filapilot/shared";
import { candidateSpools, usableSpools } from "../../lib/printFile/matchSpools.js";
import type { FileFilament } from "../../lib/printFile/readPrintFile.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";

export const ColorDot = ({ hex }: { hex: string | null }): React.JSX.Element => (
  <span
    aria-hidden="true"
    className="inline-block h-4 w-4 shrink-0 rounded-full border border-[var(--color-border)]"
    style={{ backgroundColor: hex ?? "transparent" }}
  />
);

export function useGramFormat(): (grams: number) => string {
  const { i18n } = useTranslation();
  return (grams) => grams.toLocaleString(i18n.language, { maximumFractionDigits: 1 });
}

export const filamentTitle = (filament: FileFilament, unknown: string): string => filament.name ?? filament.type ?? unknown;

interface SpoolSelectProps {
  filament: FileFilament;
  title: string;
  chosenId: string;
  spools: readonly SpoolWithRelations[];
  isAll: boolean;
  onChoose: (spoolId: string) => void;
}

// Auswahl der Spule fuer ein Filament: die passenden derselben Materialart, sonst alle
export function SpoolSelect({ filament, title, chosenId, spools, isAll, onChoose }: SpoolSelectProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const grams = useGramFormat();
  const candidates = candidateSpools(filament, spools);
  const options = candidates.length > 0 ? candidates : usableSpools(spools);
  const label = (spool: SpoolWithRelations): string =>
    [
      `${spool.materialName} ${spool.colorName} (${spool.manufacturerName})`,
      `${grams(spool.remainingWeightG)} g`,
      spool.location,
      spool.openedAt ? null : t("spools.fileCheck.unopened"),
      isAll ? spool.inventoryName : null
    ]
      .filter(Boolean)
      .join(" · ");
  const selected = spools.find((spool) => spool.id === chosenId);

  return (
    <>
      {candidates.length === 0 && filament.type !== null && (
        <p className="text-sm text-[var(--color-text-secondary)]">
          {t("spools.fileCheck.noSpoolOfType", { type: materialTypeOf(filament.type) })}
        </p>
      )}
      <div className="flex items-center gap-2">
        <ColorDot hex={selected?.colorHex ?? null} />
        <select
          aria-label={t("spools.fileCheck.spoolFor", { filament: title })}
          value={chosenId}
          onChange={(event) => onChoose(event.target.value)}
          className="w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm"
        >
          <option value="">{t("spools.selectMaterial")}</option>
          {sortAlphabetically(options, label, i18n.language).map((spool) => (
            <option key={spool.id} value={spool.id}>
              {label(spool)}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
