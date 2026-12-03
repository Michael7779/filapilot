import { z } from "zod";

const tareWeight = z.number().int().min(0).max(10_000).nullable();

export const manufacturerSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(60),
  // Standard-Leergewicht der Spulen dieses Herstellers (g): Vorbelegung bei neuen Spulen; null = keiner
  defaultTareWeightG: tareWeight
});
export type Manufacturer = z.infer<typeof manufacturerSchema>;

// Ohne Angabe bleibt das Standard-Leergewicht beim Aendern unveraendert.
export const createManufacturerInputSchema = manufacturerSchema.omit({ id: true }).extend({ defaultTareWeightG: tareWeight.optional() });
export type CreateManufacturerInput = z.infer<typeof createManufacturerInputSchema>;
