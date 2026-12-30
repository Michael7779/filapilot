import { useState } from "react";
import { useTranslation } from "react-i18next";
import { materialTypeOf, type SpoolWithRelations } from "@filapilot/shared";
import { clearAmount, estimateFilaments, needsExtraMargin, verdictFor, type EstimateChoice, type Verdict } from "../../lib/printFile/estimate.js";
import { candidateSpools, usableSpools } from "../../lib/printFile/matchSpools.js";
import type { ModelFile } from "../../lib/printFile/readModelFile.js";
import type { FileFilament } from "../../lib/printFile/readPrintFile.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { ColorDot, filamentTitle, SpoolSelect } from "./SpoolSelect.js";

interface ModelEstimateProps {
  model: ModelFile;
  // null = alle Platten zusammen
  plate: number | null;
  spools: readonly SpoolWithRelations[];
  isAll: boolean;
}

const WALLS = [2, 3, 4, 6];
const INFILLS = [5, 10, 15, 20, 25, 40, 60, 80, 100];

function ChoiceSelect({
  label,
  value,
  options,
  optionLabel,
  onChange
}: {
  label: string;
  value: string;
  options: readonly string[];
  optionLabel: (option: string) => string;
  onChange: (value: string) => void;
}): React.JSX.Element {
  const { i18n } = useTranslation();
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
      >
        {sortAlphabetically(options, optionLabel, i18n.language).map((option) => (
          <option key={option} value={option}>
            {optionLabel(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

// Fuer Dateien ohne eigene Slicer-Angaben
function ChoiceFields({
  choice,
  types,
  onChange
}: {
  choice: EstimateChoice;
  types: readonly string[];
  onChange: (choice: EstimateChoice) => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-3 gap-2">
      <ChoiceSelect
        label={t("spools.fileCheck.estimate.material")}
        value={choice.type}
        options={types}
        optionLabel={(type) => type}
        onChange={(type) => onChange({ ...choice, type })}
      />
      <ChoiceSelect
        label={t("spools.fileCheck.estimate.walls")}
        value={String(choice.walls)}
        options={WALLS.map(String)}
        optionLabel={(walls) => walls}
        onChange={(walls) => onChange({ ...choice, walls: Number(walls) })}
      />
      <ChoiceSelect
        label={t("spools.fileCheck.estimate.infill")}
        value={String(choice.infillPercent)}
        options={INFILLS.map(String)}
        optionLabel={(infill) => `${infill} %`}
        onChange={(infill) => onChange({ ...choice, infillPercent: Number(infill) })}
      />
    </div>
  );
}

function VerdictLine({ verdict }: { verdict: Verdict }): React.JSX.Element {
  const { t } = useTranslation();
  const tone = verdict === "short" ? "text-[var(--color-danger)]" : "";
  return <p className={`text-sm font-medium ${tone}`}>{t(`spools.fileCheck.estimate.verdict.${verdict}`)}</p>;
}

function summaryOf(verdicts: readonly (Verdict | null)[]): Verdict | null {
  if (verdicts.includes("short")) {
    return "short";
  }
  if (verdicts.includes("tight")) {
    return "tight";
  }
  return verdicts.every((verdict) => verdict === "clear") ? "clear" : null;
}

// Mehrere Filamente aus derselben Spule zaehlen zusammen
function verdictsOf(
  filaments: readonly FileFilament[],
  chosen: readonly string[],
  spools: readonly SpoolWithRelations[],
  extraMargin: boolean
): (Verdict | null)[] {
  return filaments.map((_, index) => {
    const spool = spools.find((entry) => entry.id === chosen[index]);
    if (!spool) {
      return null;
    }
    const demand = filaments.reduce((sum, filament, other) => sum + (chosen[other] === spool.id ? filament.grams : 0), 0);
    return verdictFor(demand, spool.remainingWeightG, extraMargin);
  });
}

export function ModelEstimate({ model, plate, spools, isAll }: ModelEstimateProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const types = sortAlphabetically(
    [...new Set(usableSpools(spools).map((spool) => materialTypeOf(spool.materialName)))],
    (type) => type,
    i18n.language
  );
  const [choice, setChoice] = useState<EstimateChoice>({
    type: types.includes("PLA") ? "PLA" : (types[0] ?? "PLA"),
    walls: 2,
    infillPercent: 15
  });
  const [picked, setPicked] = useState<Record<number, string>>({});

  const filaments = estimateFilaments(model, plate, choice);
  const extraMargin = needsExtraMargin(model, plate);
  // Vorgeschlagen wird eine Spule, die deutlich reicht - nicht eine, die nur gerade so passt
  const suggestion = (filament: FileFilament): string =>
    candidateSpools({ ...filament, grams: clearAmount(filament.grams, extraMargin) }, spools)[0]?.id ?? "";
  const chosen = filaments.map((filament) => picked[filament.slot] ?? suggestion(filament));
  const verdicts = verdictsOf(filaments, chosen, spools, extraMargin);
  const summary = summaryOf(verdicts);
  const unassigned = verdicts.filter((verdict) => verdict === null).length;

  return (
    <div className="flex flex-col gap-3">
      {model.filaments.length === 0 && <ChoiceFields choice={choice} types={types} onChange={setChoice} />}
      <div role="status" className="flex flex-col gap-0.5 text-sm font-semibold">
        {summary !== null && (
          <p className={summary === "short" ? "text-[var(--color-danger)]" : ""}>{t(`spools.fileCheck.estimate.summary.${summary}`)}</p>
        )}
        {unassigned > 0 && <p>{t("spools.fileCheck.someUnassigned", { count: unassigned })}</p>}
      </div>
      <ul className="flex flex-col gap-2">
        {filaments.map((filament, index) => {
          const title = filamentTitle(filament, t("spools.fileCheck.unknownFilament", { slot: filament.slot }));
          const verdict = verdicts[index];
          return (
            <li key={filament.slot} className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <ColorDot hex={filament.colorHex} />
                  <span className="truncate text-sm font-semibold">{title}</span>
                </span>
                <span className="shrink-0 text-xs text-[var(--color-text-muted)]">{t("spools.fileCheck.estimate.badge")}</span>
              </div>
              <SpoolSelect
                filament={filament}
                title={title}
                chosenId={chosen[index] ?? ""}
                spools={spools}
                isAll={isAll}
                onChoose={(spoolId) => setPicked((current) => ({ ...current, [filament.slot]: spoolId }))}
              />
              {verdict && <VerdictLine verdict={verdict} />}
            </li>
          );
        })}
      </ul>
      {extraMargin && <p className="text-sm text-[var(--color-text-secondary)]">{t("spools.fileCheck.estimate.overhang")}</p>}
      {model.painted && <p className="text-sm text-[var(--color-text-secondary)]">{t("spools.fileCheck.estimate.painted")}</p>}
      <p className="text-xs text-[var(--color-text-muted)]">{t("spools.fileCheck.estimate.basis")}</p>
    </div>
  );
}
