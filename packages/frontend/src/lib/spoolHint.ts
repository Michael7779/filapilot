import type { TFunction } from "i18next";
import type { SpoolHint } from "@filapilot/shared";
import { formatEuro } from "./formatEuro.js";

export function formatDay(value: string, locale: string): string {
  return new Date(value).toLocaleDateString(locale, { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Kaufdatum, Preis und Lagerort in einer Zeile ("gekauft 01.11.2026 · 19,99 € · Regal A"); leer, wenn nichts davon bekannt ist.
export function describeSpoolHint(t: TFunction, locale: string, hint: SpoolHint): string {
  return [
    hint.purchasedAt ? t("spools.hint.bought", { date: formatDay(hint.purchasedAt, locale) }) : null,
    hint.purchasePriceCents === null ? null : formatEuro(hint.purchasePriceCents, locale),
    hint.location
  ]
    .filter(Boolean)
    .join(" · ");
}
