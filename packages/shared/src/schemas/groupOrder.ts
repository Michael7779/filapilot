import { z } from "zod";
import { manufacturerSchema } from "./manufacturer.js";
import { materialSchema } from "./material.js";
import { MAX_WISHLIST_STOCK_ENTRIES, wishlistStockBlockReasonSchema } from "./wishlistStock.js";

// Sammelbestellung ueber verbundene Installationen: eine ist Gastgeber der gemeinsamen Liste, die anderen tragen dort ein.

const ids = z.array(z.string().uuid()).min(1).max(MAX_WISHLIST_STOCK_ENTRIES);

// Beim Gastgeber: eigene Artikel als "in mein Lager uebernommen" markieren bzw. wieder freigeben
export const guestTakenInputSchema = z.object({ ids }).strict();
export type GuestTakenInput = z.infer<typeof guestTakenInputSchema>;

// Eigene Wuensche in die Sammelbestellung schicken: erst die Zuordnung zu den Stammdaten des Gastgebers ansehen
export const sendWishesPreviewInputSchema = z.object({ itemIds: ids }).strict();

export const sendWishesPreviewSchema = z.object({
  entries: z.array(
    z.object({
      itemId: z.string().uuid(),
      title: z.string(),
      quantity: z.number().int(),
      // Nur Filament braucht Hersteller und Material
      isFilament: z.boolean(),
      manufacturerName: z.string().nullable(),
      materialName: z.string().nullable(),
      // Vorschlag aus dem Namensvergleich; null = nicht gefunden
      remoteManufacturerId: z.string().uuid().nullable(),
      remoteMaterialId: z.string().uuid().nullable()
    })
  ),
  manufacturers: z.array(manufacturerSchema),
  materials: z.array(materialSchema)
});
export type SendWishesPreview = z.infer<typeof sendWishesPreviewSchema>;

export const sendWishesInputSchema = z
  .object({
    entries: z
      .array(z.object({ itemId: z.string().uuid(), manufacturerId: z.string().uuid().nullable(), materialId: z.string().uuid().nullable() }).strict())
      .min(1)
      .max(MAX_WISHLIST_STOCK_ENTRIES)
  })
  .strict();
export type SendWishesInput = z.infer<typeof sendWishesInputSchema>;

export const sendSizzleWishesInputSchema = z.object({ wishIds: ids }).strict();

export const sendResultSchema = z.object({
  sent: z.number().int().min(0),
  // Titel dessen, was nicht geschickt werden konnte (mit Grund als Text)
  failed: z.array(z.object({ title: z.string(), message: z.string() }))
});
export type SendResult = z.infer<typeof sendResultSchema>;

// Nach der Lieferung: eigene Artikel aus der Sammelbestellung als Spulen ins eigene Lager
export const takeoverInputSchema = z
  .object({ inventoryId: z.string().uuid(), itemIds: ids, purchasedAt: z.iso.date().nullable().default(null) })
  .strict();
export type TakeoverInput = z.infer<typeof takeoverInputSchema>;

export const takeoverResultSchema = z.object({
  created: z.number().int().min(0),
  stocked: z.number().int().min(0),
  skipped: z.array(z.object({ title: z.string(), reason: z.enum([...wishlistStockBlockReasonSchema.options, "NOT_AVAILABLE"]) }))
});
export type TakeoverResult = z.infer<typeof takeoverResultSchema>;
