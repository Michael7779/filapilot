import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  EMPTY_SPOOL_FILTER,
  SPOOL_SORT_KEYS,
  isFilterActive,
  type SpoolFilter,
  type SpoolSortKey,
  type SpoolWithRelations
} from "@filapilot/shared";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";

interface SpoolFilterBarProps {
  spools: readonly SpoolWithRelations[];
  filter: SpoolFilter;
  sort: SpoolSortKey;
  onFilterChange: (filter: SpoolFilter) => void;
  onSortChange: (sort: SpoolSortKey) => void;
}

const inputClass = "rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-sm text-[var(--color-text-primary)]";

// Zahl aus einem Eingabefeld (Komma oder Punkt); leer oder ungueltig = kein Grenzwert
function parseNumber(value: string): number | null {
  const parsed = Number(value.replace(",", ".").trim());
  return value.trim() === "" || !Number.isFinite(parsed) || parsed < 0 ? null : parsed;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value !== ""))];
}

// <input type="date"> arbeitet mit "YYYY-MM-DD" in der Zeitzone des Geraets - bewusst nicht ueber UTC/ISO
// umgerechnet, damit der ausgewaehlte Kalendertag lokal stimmt (wie bei der Anzeige in der Listenansicht).
function toDateInputValue(ms: number | null): string {
  if (ms === null) {
    return "";
  }
  const date = new Date(ms);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseDateInput(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
}

function startOfDayMs(value: string): number | null {
  const parsed = parseDateInput(value);
  return parsed ? new Date(parsed.year, parsed.month - 1, parsed.day, 0, 0, 0, 0).getTime() : null;
}

function endOfDayMs(value: string): number | null {
  const parsed = parseDateInput(value);
  return parsed ? new Date(parsed.year, parsed.month - 1, parsed.day, 23, 59, 59, 999).getTime() : null;
}

// Stufen fuer den Restgewicht-%-Filter ("hoechstens X %") in gleichmaessigen 10-%-Schritten.
const REMAINING_PERCENT_STEPS = [10, 20, 30, 40, 50, 60, 70, 80, 90] as const;

// Suche, Filter und Sortierung der Spulenliste (rein im Browser; die Liste ist bereits auf das Lager begrenzt).
export function SpoolFilterBar({ spools, filter, sort, onFilterChange, onSortChange }: SpoolFilterBarProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  // Zaehler, der die (unkontrollierten) Zahlenfelder beim Zuruecksetzen leert
  const [resetCount, setResetCount] = useState(0);
  // Die Filter sind dauerhaft sichtbar. Das Suchfeld ist am Desktop immer offen; nur auf dem Handy ist es eingeklappt,
  // um Platz zu sparen (Knopf "Suche") - offen bleibt es dort, solange man auf der Seite ist.
  const [searchExpanded, setSearchExpanded] = useState(false);
  const set = (patch: Partial<SpoolFilter>): void => onFilterChange({ ...filter, ...patch });

  const options = useMemo(() => {
    const manufacturers = new Map(spools.map((spool) => [spool.manufacturerId, spool.manufacturerName]));
    return {
      manufacturers: sortAlphabetically([...manufacturers], ([, name]) => name, locale),
      materials: sortAlphabetically(unique(spools.map((spool) => spool.materialName)), (name) => name, locale),
      colors: sortAlphabetically(unique(spools.map((spool) => spool.colorName)), (name) => name, locale),
      locations: sortAlphabetically(unique(spools.map((spool) => spool.location ?? "")), (name) => name, locale)
    };
  }, [spools, locale]);
  const sortOptions = sortAlphabetically([...SPOOL_SORT_KEYS], (key) => t(`spools.sort.${key}`), locale);

  const select = (label: string, value: string, onChange: (value: string) => void, entries: readonly [string, string][]): React.JSX.Element => (
    <label className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
        <option value="">{t("spools.filter.all")}</option>
        {entries.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );

  const range = (
    label: string,
    unit: string,
    min: number | null,
    max: number | null,
    onChange: (min: number | null, max: number | null) => void,
    scale: number
  ): React.JSX.Element => (
    <fieldset className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
      <legend className="mb-1">{label}</legend>
      <div className="flex items-center gap-1">
        <input
          type="text"
          inputMode="decimal"
          aria-label={`${label} ${t("spools.filter.min")}`}
          placeholder={t("spools.filter.min")}
          defaultValue={min === null ? "" : String(min / scale)}
          key={`min-${resetCount}`}
          onChange={(event) => {
            const value = parseNumber(event.target.value);
            onChange(value === null ? null : Math.round(value * scale), max);
          }}
          className={`${inputClass} w-20`}
        />
        <span>–</span>
        <input
          type="text"
          inputMode="decimal"
          aria-label={`${label} ${t("spools.filter.max")}`}
          placeholder={t("spools.filter.max")}
          defaultValue={max === null ? "" : String(max / scale)}
          key={`max-${resetCount}`}
          onChange={(event) => {
            const value = parseNumber(event.target.value);
            onChange(min, value === null ? null : Math.round(value * scale));
          }}
          className={`${inputClass} w-20`}
        />
        <span>{unit}</span>
      </div>
    </fieldset>
  );

  const dateRange = (
    label: string,
    after: number | null,
    before: number | null,
    onChange: (after: number | null, before: number | null) => void
  ): React.JSX.Element => (
    <fieldset className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
      <legend className="mb-1">{label}</legend>
      <div className="flex items-center gap-1">
        <input
          type="date"
          aria-label={`${label} ${t("spools.filter.min")}`}
          defaultValue={toDateInputValue(after)}
          key={`min-${resetCount}`}
          onChange={(event) => onChange(startOfDayMs(event.target.value), before)}
          className={`${inputClass} w-36`}
        />
        <span>–</span>
        <input
          type="date"
          aria-label={`${label} ${t("spools.filter.max")}`}
          defaultValue={toDateInputValue(before)}
          key={`max-${resetCount}`}
          onChange={(event) => onChange(after, endOfDayMs(event.target.value))}
          className={`${inputClass} w-36`}
        />
      </div>
    </fieldset>
  );

  const active = isFilterActive(filter);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSearchExpanded((current) => !current)}
          aria-expanded={searchExpanded}
          className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm font-medium text-[var(--color-text-secondary)] md:hidden"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <path d="M17 17l-4-4" strokeLinecap="round" />
          </svg>
          {t("spools.filter.searchToggle")}
          {filter.search !== "" && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: "var(--accent)" }} aria-hidden="true" />}
          <svg viewBox="0 0 20 20" className={`h-3.5 w-3.5 shrink-0 transition-transform ${searchExpanded ? "rotate-180" : ""}`} fill="currentColor" aria-hidden="true">
            <path d="M5.2 7.5a1 1 0 0 1 1.4-.1L10 10.4l3.4-3a1 1 0 1 1 1.3 1.5l-4 3.5a1 1 0 0 1-1.3 0l-4-3.5a1 1 0 0 1-.2-1.4Z" />
          </svg>
        </button>
        <input
          type="search"
          value={filter.search}
          onChange={(event) => set({ search: event.target.value })}
          placeholder={t("spools.filter.searchPlaceholder")}
          aria-label={t("spools.filter.search")}
          className={`${inputClass} order-last w-full ${searchExpanded ? "" : "hidden"} md:order-none md:block md:min-w-64 md:flex-1`}
        />
        {active && (
          <button
            type="button"
            onClick={() => {
              setResetCount((count) => count + 1);
              onFilterChange(EMPTY_SPOOL_FILTER);
            }}
            className="text-sm font-medium"
            style={{ color: "var(--accent)" }}
          >
            {t("spools.filter.reset")}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {select(t("spools.manufacturer"), filter.manufacturerId, (value) => set({ manufacturerId: value }), options.manufacturers)}
        {select(t("spools.material"), filter.materialName, (value) => set({ materialName: value }), options.materials.map((name) => [name, name]))}
        {select(t("spools.colorName"), filter.colorName, (value) => set({ colorName: value }), options.colors.map((name) => [name, name]))}
        {select(t("spools.filter.location"), filter.location, (value) => set({ location: value }), options.locations.map((name) => [name, name]))}
        {range(t("spools.filter.remaining"), "g", filter.remainingMinG, filter.remainingMaxG, (min, max) => set({ remainingMinG: min, remainingMaxG: max }), 1)}
        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
          {t("spools.filter.remainingPercent")}
          <select
            value={filter.remainingMaxPercent === null ? "" : String(filter.remainingMaxPercent)}
            onChange={(event) => set({ remainingMaxPercent: event.target.value === "" ? null : Number(event.target.value) })}
            className={inputClass}
          >
            <option value="">{t("spools.filter.all")}</option>
            {REMAINING_PERCENT_STEPS.map((step) => (
              <option key={step} value={step}>
                {t("spools.filter.remainingPercentOption", { percent: step })}
              </option>
            ))}
          </select>
        </label>
        {range(t("spools.filter.price"), "€", filter.priceMinCents, filter.priceMaxCents, (min, max) => set({ priceMinCents: min, priceMaxCents: max }), 100)}
        {dateRange(t("spools.filter.lastModified"), filter.lastModifiedAfter, filter.lastModifiedBefore, (after, before) =>
          set({ lastModifiedAfter: after, lastModifiedBefore: before })
        )}
        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--color-text-secondary)]">
          {t("spools.filter.sortBy")}
          <select value={sort} onChange={(event) => onSortChange(SPOOL_SORT_KEYS.find((key) => key === event.target.value) ?? "name")} className={inputClass}>
            {sortOptions.map((key) => (
              <option key={key} value={key}>
                {t(`spools.sort.${key}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-[var(--color-text-secondary)]">
          <input type="checkbox" checked={filter.lowStockOnly} onChange={(event) => set({ lowStockOnly: event.target.checked })} />
          {t("spools.filter.lowStockOnly")}
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-[var(--color-text-secondary)]">
          <input type="checkbox" checked={filter.unopenedOnly} onChange={(event) => set({ unopenedOnly: event.target.checked })} />
          {t("spools.filter.unopenedOnly")}
        </label>
      </div>
    </div>
  );
}
