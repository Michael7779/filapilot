import { useTranslation } from "react-i18next";
import { LocationField } from "./LocationField.js";

export interface SpoolStorageValues {
  tareWeightG: string;
  location: string;
  // "JJJJ-MM-TT" oder leer
  purchasedAt: string;
}

interface SpoolStorageFieldsProps {
  values: SpoolStorageValues;
  locations: string[];
  // false, wenn das Lager kein Leergewicht verwendet
  showTare: boolean;
  onChange: (patch: Partial<SpoolStorageValues>) => void;
}

const LABEL_CLASS = "flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]";
const INPUT_CLASS = "w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";

// Leergewicht (abschaltbar), Lagerort und Kaufdatum im Formular einer einzelnen Spule.
export function SpoolStorageFields({ values, locations, showTare, onChange }: SpoolStorageFieldsProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <div className={showTare ? "grid grid-cols-2 gap-2" : "grid grid-cols-1 gap-2"}>
        {showTare && (
          <label className={LABEL_CLASS}>
            {t("spools.tareWeight")}
            <input type="number" min={0} value={values.tareWeightG} onChange={(event) => onChange({ tareWeightG: event.target.value })} className={INPUT_CLASS} />
          </label>
        )}
        <label className={LABEL_CLASS}>
          {t("spools.purchasedAt")}
          <input type="date" value={values.purchasedAt} onChange={(event) => onChange({ purchasedAt: event.target.value })} className={INPUT_CLASS} />
        </label>
      </div>
      <LocationField label={t("spools.location")} value={values.location} suggestions={locations} onChange={(location) => onChange({ location })} />
    </>
  );
}
