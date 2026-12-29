import { z } from "zod";
import { isSafeShopUrl } from "../wishlistAccessory.js";

const colorNameSchema = z.string().trim().min(1).max(60);
// Ganze Cent-Betraege, wie bei den Spulenpreisen (max. 10.000 EUR)
const priceCentsSchema = z.number().int().min(0).max(1_000_000);
const colorHexSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const wishlistStatusSchema = z.enum(["OPEN", "ORDERED", "DONE"]);
export type WishlistStatus = z.infer<typeof wishlistStatusSchema>;

// Lieferform: egal (noch offen), Filament mit Spule oder Nachfuellung. In die Bestellliste kommt ein Wunsch nur mit
// SPOOL oder REFILL (die Route erzwingt das).
export const wishlistDeliverySchema = z.enum(["ANY", "SPOOL", "REFILL"]);
export type WishlistDelivery = z.infer<typeof wishlistDeliverySchema>;
// Festgelegte Lieferformen (ohne "egal") - so wird sie in der Bestellliste und bei der Sammel-Route angegeben.
export const wishlistChosenDeliverySchema = z.enum(["SPOOL", "REFILL"]);
export type WishlistChosenDelivery = z.infer<typeof wishlistChosenDeliverySchema>;

// Art des Wunsches: Filament oder Zubehoer & Ersatzteile (ohne Material, Farbe und Lieferform, dafuer mit Shop-Link).
export const wishlistKindSchema = z.enum(["FILAMENT", "ACCESSORY"]);
export type WishlistKind = z.infer<typeof wishlistKindSchema>;
const shopUrlSchema = z.string().trim().refine(isSafeShopUrl, "Der Link muss eine https-Adresse ohne Zugangsdaten sein.");

export const wishlistItemSchema = z.object({
  id: z.string().uuid(),
  kind: wishlistKindSchema,
  shopUrl: z.string().nullable(),
  title: z.string().min(1).max(120),
  note: z.string().max(500).nullable(),
  quantity: z.number().int().min(1).max(999),
  status: wishlistStatusSchema,
  // Spule, Nachfuellung oder egal; fuer die Bestellung ist es nicht egal (Preis und Ware sind verschieden).
  delivery: wishlistDeliverySchema,
  // Zeitpunkt, zu dem daraus Spulen im Bestand angelegt wurden (null = noch nicht)
  stockedAt: z.coerce.date().nullable(),
  // Teil der Bestellliste (aus der Wunschliste ausgewaehlt); der Status gilt fuer beide Ansichten gemeinsam.
  inOrder: z.boolean(),
  // Preis je Spule in Cent fuer die Abrechnung (null = noch nicht eingetragen)
  unitPriceCents: priceCentsSchema.nullable(),
  // Optionaler Verweis auf einen Stammdaten-Eintrag (aus den Dropdowns im Formular); der Titel bleibt die
  // massgebliche, frei editierbare Anzeige. Name als Momentaufnahme, damit er auch nach Loeschen lesbar bleibt.
  manufacturerId: z.string().uuid().nullable(),
  manufacturerName: z.string().nullable(),
  materialId: z.string().uuid().nullable(),
  materialName: z.string().nullable(),
  // Optionale Wunschfarbe (aus der Farbauswahl des Formulars, wie bei einer Spule); reiner Text, kein Katalog-Verweis,
  // weil Farben nicht in der Datenbank gepflegt werden (siehe manufacturerColorCatalog.ts).
  colorName: colorNameSchema.nullable(),
  colorHex: colorHexSchema.nullable(),
  addedByUserId: z.string().uuid().nullable(),
  addedByName: z.string(),
  createdAt: z.coerce.date(),
  updatedByName: z.string().nullable(),
  updatedAt: z.coerce.date()
});
export type WishlistItem = z.infer<typeof wishlistItemSchema>;

export const createWishlistItemInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  note: z.string().trim().max(500).nullable().default(null),
  quantity: z.number().int().min(1).max(999).default(1),
  delivery: wishlistDeliverySchema.default("ANY"),
  kind: wishlistKindSchema.default("FILAMENT"),
  shopUrl: shopUrlSchema.nullable().optional().default(null),
  manufacturerId: z.string().uuid().nullable().optional().default(null),
  materialId: z.string().uuid().nullable().optional().default(null),
  colorName: colorNameSchema.nullable().optional().default(null),
  colorHex: colorHexSchema.nullable().optional().default(null),
  // Fuer wen der Wunsch ist (ohne Angabe: die eingeloggte Person); der Name kommt immer aus der Datenbank
  addedByUserId: z.string().uuid().optional()
});
export type CreateWishlistItemInput = z.infer<typeof createWishlistItemInputSchema>;

// Inhalt (Titel/Notiz/Menge/Verweis) darf nur der Ersteller oder ein Admin aendern; den Status darf jeder aktive
// Nutzer setzen (Sammelbestellung: jeder markiert "bestellt"/"erledigt"). Die Route prueft das getrennt.
export const updateWishlistItemInputSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    note: z.string().trim().max(500).nullable(),
    quantity: z.number().int().min(1).max(999),
    status: wishlistStatusSchema,
    delivery: wishlistDeliverySchema,
    kind: wishlistKindSchema,
    shopUrl: shopUrlSchema.nullable(),
    inOrder: z.boolean(),
    unitPriceCents: priceCentsSchema.nullable(),
    manufacturerId: z.string().uuid().nullable(),
    materialId: z.string().uuid().nullable(),
    colorName: colorNameSchema.nullable(),
    colorHex: colorHexSchema.nullable(),
    addedByUserId: z.string().uuid()
  })
  .partial();
export type UpdateWishlistItemInput = z.infer<typeof updateWishlistItemInputSchema>;

// Sammel-Aenderung fuer die Bestellliste: nur Status und Auswahl (beides darf jeder aktive Nutzer), bewusst KEIN Inhalt -
// strict() lehnt Titel/Menge/... ab, sonst liesse sich die Ersteller-Pruefung der Einzel-Route umgehen.
export const BULK_WISHLIST_MAX_IDS = 500;
export const bulkUpdateWishlistInputSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(BULK_WISHLIST_MAX_IDS),
    status: wishlistStatusSchema.optional(),
    inOrder: z.boolean().optional(),
    unitPriceCents: priceCentsSchema.nullable().optional(),
    // Lieferform festlegen (nur Spule oder Nachfuellung): gilt fuer alle angegebenen Wuensche, auch beim Aufnehmen in die Bestellliste
    delivery: wishlistChosenDeliverySchema.optional()
  })
  .strict()
  .refine(
    (input) => input.status !== undefined || input.inOrder !== undefined || input.unitPriceCents !== undefined || input.delivery !== undefined,
    { message: "status, inOrder, unitPriceCents oder delivery erforderlich" }
  );
export type BulkUpdateWishlistInput = z.infer<typeof bulkUpdateWishlistInputSchema>;

// "Hinzugefuegt von" zaehlt zum Inhalt: es steuert Rechte, Mail-Empfaenger und Kostenanteil
export const CONTENT_FIELDS = ["kind", "shopUrl", "title", "note", "quantity", "manufacturerId", "materialId", "colorName", "colorHex", "addedByUserId"] as const;

// Konto, fuer das ein Wunsch eingetragen werden kann
export const wishlistPersonSchema = z.object({ id: z.string().uuid(), username: z.string() });
export type WishlistPerson = z.infer<typeof wishlistPersonSchema>;

// Nebenkosten je Hersteller fuer die Abrechnung (Versand und Rabatt in Cent); strict() lehnt fremde Schluessel ab.
export const wishlistOrderCostSchema = z.object({
  manufacturerId: z.string().uuid(),
  shippingCents: priceCentsSchema,
  discountCents: priceCentsSchema
});
export type WishlistOrderCost = z.infer<typeof wishlistOrderCostSchema>;

export const setWishlistOrderCostInputSchema = z.object({ shippingCents: priceCentsSchema, discountCents: priceCentsSchema }).strict();
export type SetWishlistOrderCostInput = z.infer<typeof setWishlistOrderCostInputSchema>;

// "Bestellung erledigt": die bestellten Eintraege, die der Client in der Rueckfrage gezaehlt hat
// includeGuests: auch Artikel von Gaesten entfernen, die sie noch nicht in ihre Installation uebernommen haben
export const completeWishlistOrderInputSchema = z.object({ itemIds: z.array(z.string().uuid()).min(1).max(500), includeGuests: z.boolean().optional() }).strict();
export type CompleteWishlistOrderInput = z.infer<typeof completeWishlistOrderInputSchema>;

// "Wunschliste leeren"
export const clearWishlistInputSchema = z.object({ includeGuests: z.boolean().optional() }).strict();
