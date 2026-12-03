import { useTranslation } from "react-i18next";
import { hasMissingValues, type SpoolWithRelations } from "@filapilot/shared";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";

export interface BulkEditFilter {
  manufacturerId: string;
  materialId: string;
  onlyMissing: boolean;
}

export const NO_BULK_EDIT_FILTER: BulkEditFilter = { manufacturerId: "", materialId: "", onlyMissing: false };

export function filterForBulkEdit(spools: SpoolWithRelations[], filter: BulkEditFilter, includeTare = true): SpoolWithRelations[] {
  return spools.filter(
    (spool) =>
      (!filter.manufacturerId || spool.manufacturerId === filter.manufacturerId) &&
      (!filter.materialId || spool.materialId === filter.materialId) &&
      (!filter.onlyMissing || hasMissingValues(spool, includeTare))
  );
}

interface SpoolBulkEditFiltersProps {
  spools: SpoolWithRelations[];
  filter: BulkEditFilter;
  showTare: boolean;
  onChange: (filter: BulkEditFilter) => void;
}

const SELECT_CLASS = "w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text-primary)]";

export function SpoolBulkEditFilters({ spools, filter, showTare, onChange }: SpoolBulkEditFiltersProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const options = (entries: [string, string][]): [string, string][] => sortAlphabetically([...new Map(entries)], ([, name]) => name, i18n.language);
  const manufacturers = options(spools.map((spool) => [spool.manufacturerId, spool.manufacturerName]));
  const materials = options(
    spools.filter((spool) => !filter.manufacturerId || spool.manufacturerId === filter.manufacturerId).map((spool) => [spool.materialId, spool.materialName])
  );
  const select = (label: string, value: string, entries: [string, string][], apply: (next: string) => void): React.JSX.Element => (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
      {label}
      <select value={value} onChange={(event) => apply(event.target.value)} className={SELECT_CLASS}>
        <option value="">{t("massEdit.all")}</option>
        {entries.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {select(t("spools.manufacturer"), filter.manufacturerId, manufacturers, (manufacturerId) => onChange({ ...filter, manufacturerId, materialId: "" }))}
        {select(t("spools.material"), filter.materialId, materials, (materialId) => onChange({ ...filter, materialId }))}
      </div>
      <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
        <input type="checkbox" checked={filter.onlyMissing} onChange={(event) => onChange({ ...filter, onlyMissing: event.target.checked })} />
        {t(showTare ? "massEdit.onlyMissing" : "massEdit.onlyMissingNoTare")}
      </label>
    </div>
  );
}
