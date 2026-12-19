import { useTranslation } from "react-i18next";
import type { SizzleWishFilter } from "../lib/sizzleWishFilter.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { STATUS_ORDER } from "../lib/wishlistStatus.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";

interface SizzleFilterBarProps {
  filter: SizzleWishFilter;
  // Namen aller Personen mit Wuenschen, schon alphabetisch sortiert
  people: readonly string[];
  onChange: (filter: SizzleWishFilter) => void;
}

// Suche, Status- und Personen-Filter der SizzleBrothers-Wunschliste
export function SizzleFilterBar({ filter, people, onChange }: SizzleFilterBarProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <input
        type="search"
        value={filter.search}
        onChange={(event) => onChange({ ...filter, search: event.target.value })}
        placeholder={t("sizzle.filter.search")}
        aria-label={t("sizzle.filter.search")}
        className={`${WISHLIST_INPUT_CLASS} min-w-40 flex-1`}
      />
      <select value={filter.status} onChange={(event) => onChange({ ...filter, status: STATUS_ORDER.find((status) => status === event.target.value) ?? "" })} aria-label={t("wishlist.statusLabel")} className={WISHLIST_INPUT_CLASS}>
        <option value="">{t("sizzle.filter.anyStatus")}</option>
        {sortAlphabetically(STATUS_ORDER, (status) => t(`wishlist.status.${status}`), i18n.language).map((status) => (
          <option key={status} value={status}>
            {t(`wishlist.status.${status}`)}
          </option>
        ))}
      </select>
      <select value={filter.addedBy} onChange={(event) => onChange({ ...filter, addedBy: event.target.value })} aria-label={t("sizzle.filter.person")} className={WISHLIST_INPUT_CLASS}>
        <option value="">{t("sizzle.filter.anyPerson")}</option>
        {people.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
