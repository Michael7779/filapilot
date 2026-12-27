import { bulkEditSpoolsInputSchema, plannedBulkChanges, type BulkEditChanges, type Manufacturer, type SpoolWithRelations } from "@filapilot/shared";

// Die Eingabefelder der Massenaenderung (Text); leer = dieses Feld nicht anfassen.
export interface BulkEditValues {
  priceEuro: string;
  location: string;
  tare: string;
  purchasedAt: string;
  overwrite: boolean;
}

export const EMPTY_BULK_EDIT_VALUES: BulkEditValues = { priceEuro: "", location: "", tare: "", purchasedAt: "", overwrite: false };

export type BulkEditDraft = { kind: "empty" } | { kind: "invalid" } | { kind: "ok"; changes: BulkEditChanges };

const changesSchema = bulkEditSpoolsInputSchema.shape.changes;

export function readBulkEditValues(values: BulkEditValues): BulkEditDraft {
  const changes = {
    ...(values.priceEuro.trim() ? { purchasePriceCents: Math.round(Number(values.priceEuro) * 100) } : {}),
    ...(values.location.trim() ? { location: values.location.trim() } : {}),
    ...(values.tare.trim() ? { tareWeightG: Number(values.tare) } : {}),
    ...(values.purchasedAt ? { purchasedAt: values.purchasedAt } : {})
  };
  if (Object.keys(changes).length === 0) {
    return { kind: "empty" };
  }
  const parsed = changesSchema.safeParse(changes);
  return parsed.success ? { kind: "ok", changes: parsed.data } : { kind: "invalid" };
}

// Wie viele der ausgewaehlten Spulen sich wirklich aendern wuerden.
export function countAffected(spools: readonly SpoolWithRelations[], draft: BulkEditDraft, overwrite: boolean): number {
  return draft.kind === "ok" ? spools.filter((spool) => Object.keys(plannedBulkChanges(spool, draft.changes, overwrite)).length > 0).length : 0;
}

// Haben alle ausgewaehlten Spulen denselben Hersteller mit Standard-Leergewicht, kann man es mit einem Klick uebernehmen.
export function commonDefaultTare(spools: readonly SpoolWithRelations[], manufacturers: readonly Manufacturer[]): number | null {
  const ids = new Set(spools.map((spool) => spool.manufacturerId));
  const [only] = ids;
  return ids.size === 1 ? (manufacturers.find((manufacturer) => manufacturer.id === only)?.defaultTareWeightG ?? null) : null;
}
