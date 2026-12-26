import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  PROFILE_LEVEL_KEYS,
  PROFILE_RATING_KEYS,
  materialProfileValuesSchema,
  type MaterialProfileEntry,
  type MaterialProfileValues
} from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { CatalogModalForm } from "./CatalogModalForm.js";

const INPUT_CLASS = "rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";
const LABEL_CLASS = "flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]";

interface MaterialProfileModalProps {
  // Eintrag, dessen Werte bearbeitet werden (beim Hinzufuegen: die Vorlage fuer die Startwerte)
  entry: MaterialProfileEntry;
  // Nur beim Hinzufuegen: die Materialarten, fuer die es noch keine Eigenschaften gibt
  typeChoices: string[] | null;
  onClose: () => void;
  onSaved: (entries: MaterialProfileEntry[]) => void;
}

// Dialog zum Bearbeiten der Eigenschaften einer Materialart (nur Admins): gefuehrte Auswahl statt freier Texte, ausser dem Hinweis "Gut fuer".
export function MaterialProfileModal({ entry, typeChoices, onClose, onSaved }: MaterialProfileModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [type, setType] = useState(typeChoices ? (typeChoices[0] ?? "") : entry.type);
  const [values, setValues] = useState<MaterialProfileValues>(() => materialProfileValuesSchema.parse(entry));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = <K extends keyof MaterialProfileValues>(key: K, value: MaterialProfileValues[K]): void => setValues((current) => ({ ...current, [key]: value }));
  const numberField = (key: "nozzleMinC" | "nozzleMaxC" | "bedMinC" | "bedMaxC", label: string): React.JSX.Element => (
    <label className={LABEL_CLASS}>
      {label}
      <input type="number" inputMode="numeric" className={INPUT_CLASS} value={values[key]} onChange={(event) => set(key, Number(event.target.value))} />
    </label>
  );

  // Nur die Enden der Skala tragen eine Beschriftung
  function scaleLabel(step: number): string {
    const label = { 1: t("profiles.scaleLow"), 5: t("profiles.scaleHigh") }[step];
    return label ? t("profiles.scale", { value: step, label }) : String(step);
  }

  async function submit(): Promise<void> {
    setError(null);
    const parsed = materialProfileValuesSchema.safeParse(values);
    if (!parsed.success || type === "") {
      setError(t("profiles.saveFailed"));
      return;
    }
    setSubmitting(true);
    try {
      onSaved(await apiRequest<MaterialProfileEntry[]>(`/material-profiles/${encodeURIComponent(type)}`, { method: "PUT", body: JSON.stringify(parsed.data) }));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("profiles.saveFailed"));
      setSubmitting(false);
    }
  }

  return (
    <CatalogModalForm
      title={typeChoices ? t("profiles.addTitle") : t("profiles.editTitle", { type: entry.type })}
      error={error}
      submitting={submitting}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {typeChoices && (
        <label className={LABEL_CLASS}>
          {t("profiles.type")}
          <select className={INPUT_CLASS} value={type} onChange={(event) => setType(event.target.value)}>
            {sortAlphabetically(typeChoices, (choice) => choice, i18n.language).map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        </label>
      )}
      {PROFILE_RATING_KEYS.map((key) => (
        <label key={key} className={LABEL_CLASS}>
          {t(`compare.row.${key}`)}
          <select className={INPUT_CLASS} value={values[key]} onChange={(event) => set(key, Number(event.target.value))}>
            {[1, 2, 3, 4, 5].map((step) => (
              <option key={step} value={step}>
                {scaleLabel(step)}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className={LABEL_CLASS}>
        {t("profiles.heatResistanceC")}
        <input
          type="number"
          inputMode="numeric"
          min={30}
          max={400}
          className={INPUT_CLASS}
          value={values.heatResistanceC ?? ""}
          onChange={(event) => set("heatResistanceC", event.target.value === "" ? null : Number(event.target.value))}
        />
      </label>
      <p className="text-sm font-medium text-[var(--color-text-secondary)]">{t("profiles.temperatures")}</p>
      <div className="grid grid-cols-2 gap-3">
        {numberField("nozzleMinC", t("profiles.nozzleMin"))}
        {numberField("nozzleMaxC", t("profiles.nozzleMax"))}
        {numberField("bedMinC", t("profiles.bedMin"))}
        {numberField("bedMaxC", t("profiles.bedMax"))}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={values.enclosure} onChange={(event) => set("enclosure", event.target.checked)} />
        {t("compare.row.enclosure")}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={values.abrasive} onChange={(event) => set("abrasive", event.target.checked)} />
        {t("compare.row.abrasive")}
      </label>
      {PROFILE_LEVEL_KEYS.map((key) => (
        <label key={key} className={LABEL_CLASS}>
          {t(`compare.row.${key}`)}
          <select className={INPUT_CLASS} value={values[key]} onChange={(event) => set(key, Number(event.target.value))}>
            {[0, 1, 2].map((level) => (
              <option key={level} value={level}>
                {t(`compare.level.${key}.${level}`)}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className={LABEL_CLASS}>
        {t("profiles.useCases")}
        <input className={INPUT_CLASS} maxLength={200} value={values.useCases} onChange={(event) => set("useCases", event.target.value)} />
      </label>
    </CatalogModalForm>
  );
}
