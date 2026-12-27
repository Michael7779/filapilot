import { useTranslation } from "react-i18next";
import type { BulkEditValues } from "../lib/bulkEditForm.js";
import { LocationField } from "./LocationField.js";

interface SpoolBulkEditValuesProps {
  values: BulkEditValues;
  locations: string[];
  // Standard-Leergewicht, wenn alle ausgewaehlten Spulen vom selben Hersteller sind
  defaultTare: number | null;
  showTare: boolean;
  onChange: (patch: Partial<BulkEditValues>) => void;
}

const LABEL_CLASS = "flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]";
const INPUT_CLASS = "w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";

export function SpoolBulkEditValues({ values, locations, defaultTare, showTare, onChange }: SpoolBulkEditValuesProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-lg border border-[var(--color-border)] p-3">
      <legend className="px-1 text-sm font-semibold">{t("massEdit.valuesTitle")}</legend>
      <p className="text-xs text-[var(--color-text-muted)]">{t("massEdit.keepHint")}</p>
      <div className={showTare ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "grid grid-cols-1 gap-3"}>
        <label className={LABEL_CLASS}>
          {t("spools.purchasePrice")}
          <input type="number" step="0.01" min={0} value={values.priceEuro} onChange={(event) => onChange({ priceEuro: event.target.value })} className={INPUT_CLASS} />
        </label>
        {showTare && (
          <label className={LABEL_CLASS}>
            {t("spools.tareWeight")}
            <input type="number" min={0} value={values.tare} onChange={(event) => onChange({ tare: event.target.value })} className={INPUT_CLASS} />
            {defaultTare !== null && values.tare !== String(defaultTare) && (
              <button type="button" onClick={() => onChange({ tare: String(defaultTare) })} className="w-fit text-xs font-medium" style={{ color: "var(--accent)" }}>
                {t("massEdit.useDefaultTare", { value: defaultTare })}
              </button>
            )}
          </label>
        )}
      </div>
      <label className={LABEL_CLASS}>
        {t("spools.purchasedAt")}
        <input type="date" value={values.purchasedAt} onChange={(event) => onChange({ purchasedAt: event.target.value })} className={INPUT_CLASS} />
      </label>
      <LocationField label={t("spools.location")} value={values.location} suggestions={locations} onChange={(location) => onChange({ location })} />
      <div className="flex flex-col gap-1 text-sm text-[var(--color-text-secondary)]">
        {[false, true].map((overwrite) => (
          <label key={String(overwrite)} className="flex items-center gap-2">
            <input type="radio" name="mass-edit-mode" checked={values.overwrite === overwrite} onChange={() => onChange({ overwrite })} />
            {t(overwrite ? "massEdit.modeOverwrite" : "massEdit.modeFill")}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
