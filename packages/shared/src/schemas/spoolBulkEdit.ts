import { z } from "zod";

// Massenaenderung: Kaufpreis, Lagerort und Leergewicht in mehreren ausgewaehlten Spulen eines Lagers auf einmal setzen.

export const MAX_BULK_EDIT_SPOOLS = 500;

export const bulkEditChangesSchema = z
  .object({
    purchasePriceCents: z.number().int().min(0).max(1_000_000).optional(),
    location: z.string().trim().min(1).max(60).optional(),
    tareWeightG: z.number().int().min(0).max(10_000).optional()
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), { message: "Keine Aenderung angegeben." });
export type BulkEditChanges = z.infer<typeof bulkEditChangesSchema>;

export const bulkEditSpoolsInputSchema = z.object({
  inventoryId: z.string().uuid(),
  spoolIds: z
    .array(z.string().uuid())
    .min(1)
    .max(MAX_BULK_EDIT_SPOOLS)
    .refine((ids) => new Set(ids).size === ids.length, { message: "Jede Spule nur einmal." }),
  changes: bulkEditChangesSchema,
  // false = nur fehlende Angaben ergaenzen, true = auch vorhandene Werte ersetzen
  overwrite: z.boolean().default(false)
});
export type BulkEditSpoolsInput = z.infer<typeof bulkEditSpoolsInputSchema>;

export interface BulkEditSpoolsResult {
  updated: number;
}
