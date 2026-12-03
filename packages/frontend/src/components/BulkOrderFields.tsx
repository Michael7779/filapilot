import { useTranslation } from "react-i18next";
import type { Inventory } from "@filapilot/shared";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { LocationField } from "./LocationField.js";

export interface BulkOrderValues {
  inventoryId: string;
  location: string;
  // "JJJJ-MM-TT" oder leer
  purchasedAt: string;
  alreadyOpened: boolean;
}

interface BulkOrderFieldsProps {
  values: BulkOrderValues;
  inventories: Inventory[];
  locations: string[];
  onChange: (patch: Partial<BulkOrderValues>) => void;
}

const LABEL_CLASS = "flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]";
const INPUT_CLASS = "w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";

// Angaben, die fuer die ganze Bestellung gelten.
export function BulkOrderFields({ values, inventories, locations, onChange }: BulkOrderFieldsProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {inventories.length > 1 && (
          <label className={LABEL_CLASS}>
            {t("spools.inventory")}
            <select value={values.inventoryId} onChange={(event) => onChange({ inventoryId: event.target.value })} className={INPUT_CLASS}>
              {sortAlphabetically(inventories, (entry) => entry.name, i18n.language).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <LocationField label={t("spools.location")} value={values.location} suggestions={locations} onChange={(location) => onChange({ location })} />
        <label className={LABEL_CLASS}>
          {t("spools.purchasedAt")}
          <input type="date" value={values.purchasedAt} onChange={(event) => onChange({ purchasedAt: event.target.value })} className={INPUT_CLASS} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
        <input type="checkbox" checked={values.alreadyOpened} onChange={(event) => onChange({ alreadyOpened: event.target.checked })} />
        {t("spools.bulk.alreadyOpened")}
      </label>
    </>
  );
}
