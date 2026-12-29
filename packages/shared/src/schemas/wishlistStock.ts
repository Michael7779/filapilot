import { z } from "zod";
import { wishlistDeliverySchema } from "./wishlist.js";

// Hoechstens so viele Wuensche und Spulen je Aufruf (wie bei "Mehrere Spulen"): schuetzt die Datenbank vor riesigen Anfragen.
export const MAX_WISHLIST_STOCK_ENTRIES = 100;
export const MAX_WISHLIST_STOCK_SPOOLS = 200;

// Warum aus einem Wunsch (noch) keine Spule angelegt werden kann.
export const wishlistStockBlockReasonSchema = z.enum(["NO_CATALOG", "NO_DELIVERY", "MATERIAL_MISMATCH"]);
export type WishlistStockBlockReason = z.infer<typeof wishlistStockBlockReasonSchema>;

// Zusaetzliche Gruende, aus denen ein Wunsch beim Anlegen uebersprungen wird.
export const wishlistStockSkipReasonSchema = z.enum([...wishlistStockBlockReasonSchema.options, "NOT_FOUND", "NOT_IN_ORDER", "ALREADY_STOCKED"]);
export type WishlistStockSkipReason = z.infer<typeof wishlistStockSkipReasonSchema>;

export const wishlistStockEntrySchema = z.object({
  itemId: z.string().uuid(),
  title: z.string(),
  quantity: z.number().int().min(1),
  delivery: wishlistDeliverySchema,
  // Preis je Spule, der angelegt wuerde (Preis des Wunsches, sonst Richtpreis des Materials, sonst leer)
  unitPriceCents: z.number().int().min(0).nullable(),
  manufacturerName: z.string().nullable(),
  materialName: z.string().nullable(),
  colorName: z.string().nullable(),
  colorHex: z.string().nullable(),
  addedByName: z.string(),
  // Bestelldatum (JJJJ-MM-TT), wenn der Wunsch aus einer Bestellbestaetigung kam - Vorschlag fuer das Kaufdatum
  orderedAt: z.string().nullable(),
  blockReason: wishlistStockBlockReasonSchema.nullable(),
  // Lager der Person, die den Wunsch hatte, soweit der anfragende Nutzer dort bearbeiten darf
  suggestedInventoryId: z.string().uuid().nullable(),
  // Wunsch eines Gasts aus einer verbundenen Installation: er uebernimmt ihn selbst, hier nur auf ausdrueckliche Wahl
  fromGuest: z.boolean()
});
export type WishlistStockEntry = z.infer<typeof wishlistStockEntrySchema>;

export interface WishlistStockPreview {
  entries: WishlistStockEntry[];
  // Lager, in die der Nutzer Spulen anlegen darf
  inventories: { id: string; name: string }[];
}

export const createWishlistStockInputSchema = z
  .object({
    // Kaufdatum der Bestellung (JJJJ-MM-TT); leer = ohne Kaufdatum
    purchasedAt: z.iso.date().nullable().default(null),
    entries: z
      .array(z.object({ itemId: z.string().uuid(), inventoryId: z.string().uuid() }).strict())
      .min(1)
      .max(MAX_WISHLIST_STOCK_ENTRIES)
  })
  .strict()
  .refine((input) => new Set(input.entries.map((entry) => entry.itemId)).size === input.entries.length, {
    message: "Ein Wunsch darf nur einmal vorkommen."
  });
export type CreateWishlistStockInput = z.infer<typeof createWishlistStockInputSchema>;

export interface WishlistStockResult {
  // Anzahl der neu angelegten Spulen und der Wuensche, die dabei abgehakt wurden
  created: number;
  stocked: number;
  skipped: { itemId: string; reason: WishlistStockSkipReason }[];
}
