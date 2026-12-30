import { useTranslation } from "react-i18next";
import type { SpoolWithRelations } from "@filapilot/shared";
import { checkFilaments, type FilamentCheck } from "../../lib/printFile/matchSpools.js";
import type { FileFilament } from "../../lib/printFile/readPrintFile.js";
import { ColorDot, filamentTitle, SpoolSelect, useGramFormat } from "./SpoolSelect.js";

interface PrintFileResultProps {
  filaments: readonly FileFilament[];
  // Gewaehlte Spule je Filament, gleiche Reihenfolge ("" = keine)
  chosen: readonly string[];
  spools: readonly SpoolWithRelations[];
  isAll: boolean;
  onChoose: (slot: number, spoolId: string) => void;
}

function CheckStatus({ check }: { check: FilamentCheck }): React.JSX.Element | null {
  const { t } = useTranslation();
  const grams = useGramFormat();
  if (check.status === "unassigned") {
    return null;
  }
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      {check.status === "enough" ? (
        <p className="font-medium">{t("spools.fileCheck.enough", { rest: grams(check.restG) })}</p>
      ) : (
        <p className="font-medium text-[var(--color-danger)]">
          {t("spools.fileCheck.short", { missing: grams(check.missingG) })}
          {check.extraSpools > 0 && ` ${t("spools.fileCheck.extraSpools", { count: check.extraSpools })}`}
        </p>
      )}
      {check.shared && <p className="text-[var(--color-text-muted)]">{t("spools.fileCheck.shared", { demand: grams(check.demandG) })}</p>}
    </div>
  );
}

function FilamentRow({
  filament,
  chosenId,
  check,
  spools,
  isAll,
  onChoose
}: {
  filament: FileFilament;
  chosenId: string;
  check: FilamentCheck;
  spools: readonly SpoolWithRelations[];
  isAll: boolean;
  onChoose: (spoolId: string) => void;
}): React.JSX.Element {
  const { t } = useTranslation();
  const grams = useGramFormat();
  const title = filamentTitle(filament, t("spools.fileCheck.unknownFilament", { slot: filament.slot }));

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <ColorDot hex={filament.colorHex} />
          <span className="truncate text-sm font-semibold">{title}</span>
        </span>
        <span className="shrink-0 text-sm font-semibold">{grams(filament.grams)} g</span>
      </div>
      <SpoolSelect filament={filament} title={title} chosenId={chosenId} spools={spools} isAll={isAll} onChoose={onChoose} />
      <CheckStatus check={check} />
    </li>
  );
}

export function PrintFileResult({ filaments, chosen, spools, isAll, onChoose }: PrintFileResultProps): React.JSX.Element {
  const { t } = useTranslation();
  const checks = checkFilaments(filaments, chosen, spools);
  const short = checks.filter((check) => check.status === "short").length;
  const unassigned = checks.filter((check) => check.status === "unassigned").length;

  return (
    <div className="flex flex-col gap-3">
      <div role="status" className="flex flex-col gap-0.5 text-sm font-semibold">
        {short === 0 && unassigned === 0 && <p>{t("spools.fileCheck.allEnough")}</p>}
        {short > 0 && <p className="text-[var(--color-danger)]">{t("spools.fileCheck.someShort", { count: short })}</p>}
        {unassigned > 0 && <p>{t("spools.fileCheck.someUnassigned", { count: unassigned })}</p>}
      </div>
      <ul className="flex flex-col gap-2">
        {filaments.map((filament, index) => (
          <FilamentRow
            key={filament.slot}
            filament={filament}
            chosenId={chosen[index] ?? ""}
            check={checks[index] ?? { status: "unassigned" }}
            spools={spools}
            isAll={isAll}
            onChoose={(spoolId) => onChoose(filament.slot, spoolId)}
          />
        ))}
      </ul>
      <p className="text-xs text-[var(--color-text-muted)]">{t("spools.fileCheck.basis")}</p>
    </div>
  );
}
