import { useTranslation } from "react-i18next";
import type { WishlistPerson } from "@filapilot/shared";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";

interface WishlistPersonSelectProps {
  people: readonly WishlistPerson[];
  value: string;
  // Name eines inzwischen geloeschten Kontos, dem der Wunsch noch zugeschrieben ist
  formerName: string | null;
  className?: string;
  onChange: (userId: string) => void;
}

// "Hinzugefuegt von": so laesst sich ein Wunsch fuer jemand anderen eintragen. Ohne geladene Konten erscheint nichts.
export function WishlistPersonSelect({ people, value, formerName, className, onChange }: WishlistPersonSelectProps): React.JSX.Element | null {
  const { t, i18n } = useTranslation();
  if (people.length === 0) {
    return null;
  }
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)] sm:col-span-2">
      {t("wishlist.person.label")}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={className}>
        {value === "" && <option value="">{formerName}</option>}
        {sortAlphabetically(people, (person) => person.username, i18n.language).map((person) => (
          <option key={person.id} value={person.id}>
            {person.username}
          </option>
        ))}
      </select>
      <span className="text-xs font-normal text-[var(--color-text-muted)]">{t("wishlist.person.hint")}</span>
    </label>
  );
}
