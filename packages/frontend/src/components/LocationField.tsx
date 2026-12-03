import { useId } from "react";

interface LocationFieldProps {
  label: string;
  value: string;
  // schon benutzte Lagerorte zum Auswaehlen; ein neuer laesst sich weiterhin eintippen
  suggestions: string[];
  onChange: (value: string) => void;
  placeholder?: string;
}

// Lagerort: Auswahl der schon benutzten Orte (damit nicht "Regal A" und "regal a" entstehen), neue Orte durch Tippen.
export function LocationField({ label, value, suggestions, onChange, placeholder }: LocationFieldProps): React.JSX.Element {
  const listId = useId();
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
      {label}
      <input
        type="text"
        list={listId}
        value={value}
        maxLength={60}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]"
      />
      <datalist id={listId}>
        {suggestions.map((suggestion) => (
          <option key={suggestion} value={suggestion} />
        ))}
      </datalist>
    </label>
  );
}
