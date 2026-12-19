import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Manufacturer, Material } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { MaterialPriceFields, centsToEuroInput, euroInputToCents } from "./MaterialPriceFields.js";
import { CatalogModalForm } from "./CatalogModalForm.js";

export const INPUT_CLASS =
  "rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";

export const LABEL_CLASS = "flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]";

export const ALL = "__all__";

export const GENERIC = "__generic__";

// "60 °C" bei nur einem Wert, sonst "60–80 °C" als Bereich.
export function bedTempLabel(bedTempC: number | null, bedTempMaxC: number | null): string {
  if (bedTempC === null) {
    return "";
  }
  const range = bedTempMaxC !== null ? `${bedTempC}–${bedTempMaxC}` : String(bedTempC);
  return ` · ${range} °C`;
}

export function MaterialModal({
  initial,
  manufacturers,
  defaultManufacturerId,
  onClose,
  onSaved
}: {
  initial: Material | null;
  manufacturers: Manufacturer[];
  defaultManufacturerId: string;
  onClose: () => void;
  onSaved: () => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [manufacturerId, setManufacturerId] = useState(
    initial ? (initial.manufacturerId ?? "") : defaultManufacturerId
  );
  const [name, setName] = useState(initial?.name ?? "");
  const [minC, setMinC] = useState(initial ? String(initial.printTempMinC) : "");
  const [maxC, setMaxC] = useState(initial ? String(initial.printTempMaxC) : "");
  const [bedC, setBedC] = useState(initial?.bedTempC != null ? String(initial.bedTempC) : "");
  const [bedMaxC, setBedMaxC] = useState(initial?.bedTempMaxC != null ? String(initial.bedTempMaxC) : "");
  const [density, setDensity] = useState(initial?.densityGCm3 != null ? String(initial.densityGCm3) : "");
  const [diameter, setDiameter] = useState(String(initial?.filamentDiameterMm ?? 1.75));
  const [priceRefill, setPriceRefill] = useState(centsToEuroInput(initial?.priceRefillCents ?? null));
  const [priceWithSpool, setPriceWithSpool] = useState(centsToEuroInput(initial?.priceWithSpoolCents ?? null));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function save(): Promise<void> {
    if (!name.trim() || !minC || !maxC) {
      setError(t("catalog.materialFieldsRequired"));
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(initial ? `/materials/${initial.id}` : "/materials", {
        method: initial ? "PATCH" : "POST",
        body: JSON.stringify({
          name: name.trim(),
          manufacturerId: manufacturerId || null,
          printTempMinC: Number(minC),
          printTempMaxC: Number(maxC),
          bedTempC: bedC ? Number(bedC) : null,
          bedTempMaxC: bedMaxC ? Number(bedMaxC) : null,
          densityGCm3: density ? Number(density) : null,
          filamentDiameterMm: Number(diameter) || 1.75,
          priceRefillCents: euroInputToCents(priceRefill),
          priceWithSpoolCents: euroInputToCents(priceWithSpool)
        })
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("settings.saveFailed"));
      setSubmitting(false);
    }
  }

  return (
    <CatalogModalForm
      title={initial ? t("catalog.editMaterial") : t("catalog.newMaterial")}
      error={error}
      submitting={submitting}
      onClose={onClose}
      onSubmit={() => void save()}
    >
      <label className={LABEL_CLASS}>
        {t("spools.manufacturer")}
        <select value={manufacturerId} onChange={(e) => setManufacturerId(e.target.value)} className={INPUT_CLASS}>
          <option value="">{t("catalog.generic")}</option>
          {sortAlphabetically(manufacturers, (m) => m.name, i18n.language).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        {t("catalog.name")}
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={INPUT_CLASS} />
      </label>
      <div className="flex gap-2">
        <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
          {t("catalog.nozzleMin")}
          <input type="number" value={minC} onChange={(e) => setMinC(e.target.value)} className={INPUT_CLASS} />
        </label>
        <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
          {t("catalog.nozzleMax")}
          <input type="number" value={maxC} onChange={(e) => setMaxC(e.target.value)} className={INPUT_CLASS} />
        </label>
        <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
          {t("catalog.bed")}
          <input type="number" value={bedC} onChange={(e) => setBedC(e.target.value)} className={INPUT_CLASS} />
        </label>
        <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
          {t("catalog.bedMax")}
          <input type="number" value={bedMaxC} onChange={(e) => setBedMaxC(e.target.value)} className={INPUT_CLASS} />
        </label>
      </div>
      <div className="flex gap-2">
        <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
          {t("catalog.density")}
          <input type="number" step="0.01" min="0" value={density} onChange={(e) => setDensity(e.target.value)} className={INPUT_CLASS} />
        </label>
        <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
          {t("catalog.diameter")}
          <select value={diameter} onChange={(e) => setDiameter(e.target.value)} className={INPUT_CLASS}>
            <option value="1.75">1,75 mm</option>
            <option value="2.85">2,85 mm</option>
          </select>
        </label>
      </div>
      <p className="-mt-2 text-xs text-[var(--color-text-muted)]">{t("catalog.densityHint")}</p>
      <MaterialPriceFields priceWithSpool={priceWithSpool} priceRefill={priceRefill} onWithSpoolChange={setPriceWithSpool} onRefillChange={setPriceRefill} />
    </CatalogModalForm>
  );
}
