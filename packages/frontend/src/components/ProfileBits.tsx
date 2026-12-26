import { useTranslation } from "react-i18next";

// Bewertung von 1 bis 5 als fuenf kleine Balken
export function RatingBars({ value }: { value: number }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <span className="inline-flex gap-[3px] align-middle" role="img" aria-label={t("compare.ratingOf", { value })}>
      {[1, 2, 3, 4, 5].map((step) => (
        <i key={step} className="block h-1.5 w-3.5 rounded-sm" style={{ backgroundColor: step <= value ? "var(--accent)" : "var(--color-border-strong)" }} />
      ))}
    </span>
  );
}

// Die Temperatur zur Hitzebestaendigkeit neben den Balken; ohne Angabe erscheint nichts
export function HeatTemperature({ celsius }: { celsius: number | null }): React.JSX.Element | null {
  const { t } = useTranslation();
  return celsius === null ? null : <span className="whitespace-nowrap align-middle tabular-nums">{t("compare.heatUpTo", { celsius })}</span>;
}

// Ein Merkmal als Marke: auffaellig (gelb), wenn es ein Nachteil ist, sonst dezent
export function ProfileTag({ text, warn }: { text: string; warn: boolean }): React.JSX.Element {
  const color = warn ? "bg-[var(--color-warning-bg)] text-[var(--color-warning)]" : "bg-[var(--color-bg)] text-[var(--color-text-secondary)]";
  return <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${color}`}>{text}</span>;
}
