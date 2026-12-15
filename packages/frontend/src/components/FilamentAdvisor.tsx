import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { MaterialProfileEntry } from "@filapilot/shared";
import { ADVISOR_PURPOSES, advise, type AdvisorAnswers, type AdvisorPurpose } from "../lib/filamentAdvisor.js";
import { profileHints } from "../lib/profileHints.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { ProfileTag } from "./ProfileBits.js";

interface FilamentAdvisorProps {
  entries: readonly MaterialProfileEntry[];
  counts: ReadonlyMap<string, number>;
  answers: AdvisorAnswers;
  onChange: (answers: AdvisorAnswers) => void;
  onCompare: (types: string[]) => void;
}

type FlagKey = "enclosure" | "hardenedNozzle" | "dryer" | "smellOk";
const FLAGS: readonly FlagKey[] = ["enclosure", "hardenedNozzle", "dryer", "smellOk"];

// "Welches Filament passt?": zwei, drei Angaben zum Teil und zum Drucker, daraus die besten Materialarten mit Begruendung.
export function FilamentAdvisor({ entries, counts, answers, onChange, onCompare }: FilamentAdvisorProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const purposeId = useId();
  const result = useMemo(() => advise(entries, answers, counts), [entries, answers, counts]);
  const purposes = sortAlphabetically<AdvisorPurpose>(ADVISOR_PURPOSES, (purpose) => t(`advisor.purpose.${purpose}`), i18n.language);
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-4" aria-labelledby={`${purposeId}-title`}>
      <h2 id={`${purposeId}-title`} className="text-base font-semibold">
        {t("advisor.title")}
      </h2>
      <p className="text-sm text-[var(--color-text-secondary)]">{t("advisor.hint")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("advisor.purposeLabel")}
          <select
            className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-2"
            value={answers.purpose}
            onChange={(event) => onChange({ ...answers, purpose: purposes.find((purpose) => purpose === event.target.value) ?? answers.purpose })}
          >
            {purposes.map((purpose) => (
              <option key={purpose} value={purpose}>
                {t(`advisor.purpose.${purpose}`)}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex flex-col gap-1.5 text-sm">
          <legend className="mb-1">{t("advisor.setupLabel")}</legend>
          {FLAGS.map((flag) => (
            <label key={flag} className="flex items-center gap-2">
              <input type="checkbox" checked={answers[flag]} onChange={(event) => onChange({ ...answers, [flag]: event.target.checked })} />
              {t(`advisor.flag.${flag}`)}
            </label>
          ))}
        </fieldset>
      </div>
      {result.top.length === 0 ? <p className="text-sm text-[var(--color-text-secondary)]">{t("advisor.empty")}</p> : <Results result={result} onCompare={onCompare} />}
    </section>
  );
}

function Results({ result, onCompare }: { result: ReturnType<typeof advise>; onCompare: (types: string[]) => void }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3">
      <ol className="grid gap-3 md:grid-cols-3">
        {result.top.map((item, index) => (
          <li key={item.entry.type} className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3 text-sm" style={index === 0 ? { borderColor: "var(--accent)" } : undefined}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-base font-semibold">
                {index + 1}. {item.entry.type}
              </span>
              <span className="text-xs text-[var(--color-text-muted)]">{t("advisor.score", { score: item.score })}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {item.reasons.map((reason) => (
                <ProfileTag key={reason.key} text={t("advisor.reason", { label: t(`compare.row.${reason.key}`), value: reason.value })} warn={false} />
              ))}
              {profileHints(item.entry)
                .filter((hint) => hint.key !== "enclosure" || hint.warn)
                .map((hint) => (
                  <ProfileTag key={hint.key} text={t(hint.textKey)} warn={hint.warn} />
                ))}
            </div>
            <span className="text-xs" style={{ color: item.stock > 0 ? "var(--accent)" : "var(--color-text-muted)" }}>
              {item.stock > 0 ? t("advisor.inStock", { count: item.stock }) : t("advisor.notInStock")}
            </span>
          </li>
        ))}
      </ol>
      <div>
        <button
          type="button"
          className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm font-medium hover:bg-[var(--color-bg)]"
          onClick={() => onCompare(result.top.map((item) => item.entry.type))}
        >
          {t("advisor.compare")}
        </button>
      </div>
      {result.excluded.length > 0 && (
        <details className="text-xs text-[var(--color-text-secondary)]">
          <summary className="w-fit cursor-pointer select-none">{t("advisor.excluded", { count: result.excluded.length })}</summary>
          <ul className="mt-1 flex flex-col gap-0.5">
            {result.excluded.map((item) => (
              <li key={item.entry.type}>
                <span className="font-medium">{item.entry.type}</span>: {t(`advisor.exclusion.${item.reason}`)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
