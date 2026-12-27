import { z } from "zod";

// Massenaenderung: Kaufpreis, Kaufdatum, Lagerort, Leergewicht und Notiz in mehreren ausgewaehlten Spulen eines Lagers auf einmal setzen.

export const MAX_BULK_EDIT_SPOOLS = 500;

export const MAX_NOTE_LENGTH = 500;
const noteText = z.string().trim().min(1).max(MAX_NOTE_LENGTH);

// Notiz: anhaengen, ersetzen oder entfernen - unabhaengig von "overwrite".
export const bulkNoteChangeSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("append"), text: noteText }),
  z.object({ mode: z.literal("replace"), text: noteText }),
  z.object({ mode: z.literal("remove") })
]);
export type BulkNoteChange = z.infer<typeof bulkNoteChangeSchema>;

export const bulkEditChangesSchema = z
  .object({
    // "JJJJ-MM-TT" wie im Dialog einer einzelnen Spule
    purchasedAt: z.iso.date().optional(),
    note: bulkNoteChangeSchema.optional(),
    purchasePriceCents: z.number().int().min(0).max(1_000_000).optional(),
    location: z.string().trim().min(1).max(60).optional(),
    tareWeightG: z.number().int().min(0).max(10_000).optional()
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), { message: "Keine Änderung angegeben." });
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

// Ausgewaehlte Spulen (ungeoeffnet oder benutzt) in ein anderes Lager verschieben.
export const moveSelectedSpoolsInputSchema = z
  .object({
    inventoryId: z.string().uuid(),
    targetInventoryId: z.string().uuid(),
    spoolIds: bulkEditSpoolsInputSchema.shape.spoolIds
  })
  .refine((input) => input.inventoryId !== input.targetInventoryId, { message: "Quell- und Ziel-Lager müssen verschieden sein." });
export type MoveSelectedSpoolsInput = z.infer<typeof moveSelectedSpoolsInputSchema>;

// Aktionen aus der Listen-Ansicht, die den Zustand der markierten Spulen aendern.
export const bulkSpoolStateInputSchema = z.object({
  inventoryId: z.string().uuid(),
  spoolIds: bulkEditSpoolsInputSchema.shape.spoolIds,
  action: z.enum(["markOpened", "archive", "unarchive"])
});
export type BulkSpoolStateInput = z.infer<typeof bulkSpoolStateInputSchema>;
export type BulkSpoolStateAction = BulkSpoolStateInput["action"];

export interface BulkEditSpoolsResult {
  updated: number;
}
