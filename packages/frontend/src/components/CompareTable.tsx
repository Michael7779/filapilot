import { useTranslation } from "react-i18next";
import { bestRatingColumns, PROFILE_RATING_KEYS, type MaterialProfileEntry, type ProfileLevelKey } from "@filapilot/shared";
import { countOf } from "../lib/compareSelection.js";

export interface CompareSlot {
  selected: MaterialProfileEntry | null;
  options: MaterialProfileEntry[];
}

interface CompareTableProps {
  slots: CompareSlot[];
  counts: ReadonlyMap<string, number>;
  onChange: (slot: number, type: string | null) => void;
}

const CELL = "px-2 py-2 text-left align-middle";
const LABEL_CELL = `${CELL} w-[28%] text-[var(--color-text-secondary)]`;
const BEST = "bg-[var(--color-accent-bg)]";

function RatingBars({ value }: { value: number }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="inline-flex gap-[3px] align-middle" role="img" aria-label={t("compare.ratingOf", { value })}>
      {[1, 2, 3, 4, 5].map((step) => (
        <i key={step} className="block h-1.5 w-3.5 rounded-sm" style={{ backgroundColor: step <= value ? "var(--accent)" : "var(--color-border-strong)" }} />
      ))}
    </span>
  );
}

// Ein Merkmal als Marke: auffaellig (gelb), wenn es ein Nachteil ist, sonst dezent
function Tag({ text, warn }: { text: string; warn: boolean }): React.JSX.Element {
  const color = warn ? "bg-[var(--color-warning-bg)] text-[var(--color-warning)]" : "bg-[var(--color-bg)] text-[var(--color-text-secondary)]";
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${color}`}>{text}</span>;
}

function GroupRow({ label }: { label: string }): React.JSX.Element {
  return (
    <tr>
      <td colSpan={4} className="bg-[var(--color-bg)] px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
        {label}
      </td>
    </tr>
  );
}

// Vergleich von bis zu drei Materialarten: oben die Dropdowns, darunter Bewertungen (der beste Wert ist hinterlegt), Druckwerte, Merkmale und Lagerbestand.
export function CompareTable({ slots, counts, onChange }: CompareTableProps): React.JSX.Element {
  const { t } = useTranslation();
  const cell = (render: (entry: MaterialProfileEntry) => React.ReactNode, highlighted?: ReadonlySet<number>): React.ReactNode =>
    slots.map((slot, index) => (
      <td key={index} className={`${CELL} ${slot.selected && highlighted?.has(index) ? BEST : ""}`}>
        {slot.selected ? render(slot.selected) : null}
      </td>
    ));
  const row = (label: string, content: React.ReactNode, key = label): React.JSX.Element => (
    <tr key={key} className="border-t border-[var(--color-border)]">
      <th scope="row" className={`${LABEL_CELL} font-normal`}>
        {label}
      </th>
      {content}
    </tr>
  );
  const level = (key: ProfileLevelKey, label: string): React.JSX.Element =>
    row(label, cell((entry) => <Tag text={t(`compare.level.${key}.${entry[key]}`)} warn={entry[key] === 2} />));
  const flag = (key: "enclosure" | "abrasive", label: string): React.JSX.Element =>
    row(label, cell((entry) => <Tag text={entry[key] ? t("compare.yes") : t("compare.no")} warn={entry[key]} />));
  const selected = slots.flatMap((slot, index) => (slot.selected ? [{ entry: slot.selected, index }] : []));

  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--color-border)] bg-white p-4">
      <table className="w-full min-w-[520px] table-fixed border-collapse text-sm">
        <thead>
          <tr>
            <th className={LABEL_CELL} />
            {slots.map((slot, index) => (
              <th key={index} className={CELL}>
                <select
                  aria-label={t("compare.slot", { n: index + 1 })}
                  value={slot.selected?.type ?? ""}
                  onChange={(event) => onChange(index, event.target.value === "" ? null : event.target.value)}
                  className="w-full rounded-lg border border-[var(--color-border)] bg-white px-2 py-1.5 text-sm font-semibold"
                >
                  {index > 0 && <option value="">{t("compare.none")}</option>}
                  {slot.options.map((option) => (
                    <option key={option.type} value={option.type}>
                      {option.type}
                    </option>
                  ))}
                </select>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <GroupRow label={t("compare.group.rating")} />
          {PROFILE_RATING_KEYS.map((key) => {
            const best = bestRatingColumns(selected.map(({ entry }) => entry[key]));
            const bestColumns = new Set(selected.filter((_item, position) => best[position]).map(({ index }) => index));
            return row(t(`compare.row.${key}`), cell((entry) => <RatingBars value={entry[key]} />, bestColumns), key);
          })}
          <GroupRow label={t("compare.group.print")} />
          {row(t("compare.row.nozzle"), cell((entry) => `${entry.nozzleMinC}–${entry.nozzleMaxC} °C`))}
          {row(t("compare.row.bed"), cell((entry) => `${entry.bedMinC}–${entry.bedMaxC} °C`))}
          {flag("enclosure", t("compare.row.enclosure"))}
          {level("drying", t("compare.row.drying"))}
          {flag("abrasive", t("compare.row.abrasive"))}
          {level("odor", t("compare.row.odor"))}
          {level("warping", t("compare.row.warping"))}
          <GroupRow label={t("compare.group.use")} />
          {row(t("compare.row.useCases"), cell((entry) => entry.useCases))}
          {row(
            t("compare.row.stock"),
            cell((entry) => {
              const count = countOf(counts, entry.type);
              return count === 0 ? <span className="text-[var(--color-text-muted)]">{t("compare.noStock")}</span> : <span className="font-medium">{count}</span>;
            })
          )}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-[var(--color-text-muted)]">{t("compare.legend")}</p>
    </div>
  );
}
