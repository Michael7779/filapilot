import { z } from "zod";
import { wishlistChosenDeliverySchema } from "./wishlist.js";

// Bestellbestaetigung des Shops (.eml) in die Bestellliste uebernehmen: erst Vorschau (nichts wird gespeichert), dann Uebernahme.

// Groesse der Datei (Text) und Anzahl der Positionen: eine echte Bestaetigung hat einige 100 KB und hoechstens ein paar Dutzend Zeilen
export const MAX_ORDER_IMPORT_CHARS = 1_500_000;
export const MAX_ORDER_IMPORT_LINES = 100;

export const orderImportPreviewInputSchema = z.object({ content: z.string().min(1).max(MAX_ORDER_IMPORT_CHARS) }).strict();
export type OrderImportPreviewInput = z.infer<typeof orderImportPreviewInputSchema>;

// Warum eine Position noch nicht uebernommen werden kann (der Nutzer waehlt dann selbst)
export const orderImportProblemSchema = z.enum(["NO_MATERIAL", "NO_COLOR", "NO_DELIVERY"]);
export type OrderImportProblem = z.infer<typeof orderImportProblemSchema>;

export interface OrderImportMatch {
  itemId: string;
  wisherName: string;
  quantity: number;
}

export interface OrderImportColorOption {
  name: string;
  hex: string;
}

// Eine Position der Bestellbestaetigung samt Vorschlag, welche Wuensche sie bedient
export interface OrderImportPreviewLine {
  // Laufende Nummer in der Bestaetigung (nur zur Anzeige)
  index: number;
  // Text aus der Bestaetigung ("PLA Matte x 2" -> Material "PLA Matte")
  materialLabel: string;
  quantity: number;
  // Farbe/Lieferform wie in der Bestaetigung angegeben (Anzeige)
  variantLabel: string;
  lineTotalCents: number;
  unitPriceCents: number;
  materialId: string | null;
  materialName: string | null;
  colorName: string | null;
  colorHex: string | null;
  delivery: z.infer<typeof wishlistChosenDeliverySchema> | null;
  // Farben zur Auswahl, wenn die Farbe nicht erkannt wurde
  colorOptions: OrderImportColorOption[];
  problems: OrderImportProblem[];
  // Wuensche, die diese Position erfuellt, und was uebrig bleibt (dafuer entsteht ein neuer Wunsch - "fuer wen?")
  matches: OrderImportMatch[];
  leftover: number;
  // Kostenlose Zugabe des Shops ("Geschenk")
  gift: boolean;
}

// Eine Position, die kein Filament ist (Zubehoer, Ersatzteile)
export interface OrderImportAccessoryLine {
  index: number;
  label: string;
  variantLabel: string;
  quantity: number;
  lineTotalCents: number;
  unitPriceCents: number;
  gift: boolean;
  // Offener Zubehoer-Wunsch mit passendem Namen (Vorbelegung), sonst null
  suggestedItemId: string | null;
}

// Offene Zubehoer-Wuensche, denen eine Position zugeordnet werden kann
export interface OrderImportAccessoryWish {
  itemId: string;
  title: string;
  quantity: number;
  wisherName: string;
}

export interface OrderImportUser {
  id: string;
  name: string;
}

export interface OrderImportPreview {
  orderNumber: string | null;
  // Bestelldatum (JJJJ-MM-TT) aus dem Kopf der E-Mail
  orderedAt: string | null;
  shippingCents: number;
  discountCents: number;
  // Diese Bestellnummer wurde schon uebernommen
  alreadyImported: boolean;
  lines: OrderImportPreviewLine[];
  // Filament, dessen Material nicht in den Stammdaten steht (wird nicht uebernommen)
  ignoredLines: string[];
  accessoryLines: OrderImportAccessoryLine[];
  accessoryWishes: OrderImportAccessoryWish[];
  // Aus dieser Bestellung wurde schon Zubehoer uebernommen (sonst laesst es sich nachholen)
  accessoriesImported: boolean;
  users: OrderImportUser[];
}

const priceCentsSchema = z.number().int().min(0).max(1_000_000);

export const orderImportLineInputSchema = z
  .object({
    materialId: z.string().uuid(),
    colorName: z.string().trim().min(1).max(60),
    quantity: z.number().int().min(1).max(999),
    delivery: wishlistChosenDeliverySchema,
    unitPriceCents: priceCentsSchema,
    // Fuer wen ein uebrig bleibender Teil als neuer Wunsch angelegt wird (leer = fuer den, der uebernimmt)
    forUserId: z.string().uuid().nullable().default(null)
  })
  .strict();
export type OrderImportLineInput = z.infer<typeof orderImportLineInputSchema>;

export const orderImportAccessoryInputSchema = z
  .object({
    // Vorhandener Zubehoer-Wunsch, der damit bestellt ist; null = neuen Wunsch anlegen
    itemId: z.string().uuid().nullable().default(null),
    title: z.string().trim().min(1).max(120),
    quantity: z.number().int().min(1).max(999),
    unitPriceCents: priceCentsSchema,
    forUserId: z.string().uuid().nullable().default(null)
  })
  .strict();
export type OrderImportAccessoryInput = z.infer<typeof orderImportAccessoryInputSchema>;

export const orderImportInputSchema = z
  .object({
    orderNumber: z.string().trim().min(4).max(40).regex(/^[A-Za-z0-9._-]+$/),
    orderedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
    shippingCents: priceCentsSchema.default(0),
    discountCents: priceCentsSchema.default(0),
    lines: z.array(orderImportLineInputSchema).max(MAX_ORDER_IMPORT_LINES),
    accessories: z.array(orderImportAccessoryInputSchema).max(MAX_ORDER_IMPORT_LINES).default([])
  })
  .strict()
  .refine((input) => input.lines.length + input.accessories.length > 0, { message: "Es ist nichts zum Uebernehmen ausgewaehlt." });
export type OrderImportInput = z.infer<typeof orderImportInputSchema>;

export interface OrderImportResult {
  // Wuensche, die der Bestellung zugeordnet wurden
  matched: number;
  // Neu angelegte Wuensche (Rest einer Position ohne Wunsch)
  created: number;
}

// Wuensche, die eine Position der Bestellung erfuellen koennen (Material, Farbe und Lieferform passen, noch nicht verbraucht),
// in der Reihenfolge, in der sie bedient werden: schon in der Bestellliste zuerst, dann der aelteste Wunsch.
export interface AllocatableWish {
  id: string;
  quantity: number;
  inOrder: boolean;
  createdAt: Date;
}

// Verteilt die bestellte Menge auf Wuensche: ein Wunsch wird nur ganz bedient (passt seine Menge nicht mehr in den Rest, bleibt er
// unberuehrt); was uebrig bleibt, ist "leftover". Reine Funktion, damit Vorschau und Uebernahme dasselbe ergeben.
export function allocateWishes(wishes: readonly AllocatableWish[], quantity: number): { matchedIds: string[]; leftover: number } {
  const ordered = [...wishes].sort((a, b) => Number(b.inOrder) - Number(a.inOrder) || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const matchedIds: string[] = [];
  let remaining = quantity;
  for (const wish of ordered) {
    if (wish.quantity <= remaining) {
      matchedIds.push(wish.id);
      remaining -= wish.quantity;
    }
  }
  return { matchedIds, leftover: remaining };
}

// Preis je Stueck aus dem Zeilenbetrag, auf ganze Cent gerundet (halbe Cent nach oben), ohne Gleitkomma.
export function unitPriceFromLine(lineTotalCents: number, quantity: number): number {
  return Math.floor((2 * lineTotalCents + quantity) / (2 * quantity));
}
