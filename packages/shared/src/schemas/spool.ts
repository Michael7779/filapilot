import { z } from "zod";
import { rawCustomFieldValuesSchema } from "./customField.js";

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const spoolSchema = z.object({
  id: z.string().uuid(),
  materialId: z.string().uuid(),
  manufacturerId: z.string().uuid(),
  // Lager der Spule (seit 0.42.0 auch in der Datenbank Pflicht).
  inventoryId: z.string().uuid(),
  colorName: z.string().min(1).max(60),
  colorHex: hexColor.nullable(),
  // Zweite Farbe bei zweifarbigem Filament (z.B. Bambu Dual-Color); null = einfarbig.
  colorHex2: hexColor.nullable(),
  initialWeightG: z.number().int().positive(),
  remainingWeightG: z.number().int().min(0),
  // Leergewicht der Spule ohne Filament (g); mit diesem Wert kann "Wiegen" aus dem gemessenen Gesamtgewicht
  // automatisch das Restgewicht errechnen, ohne dass man selbst subtrahieren muss.
  tareWeightG: z.number().int().min(0).nullable(),
  // Vom Server verwaltet (Upload ueber PUT /api/spools/:id/photo), nie vom Client frei setzbar.
  photoUrl: z.string().nullable(),
  purchasePriceCents: z.number().int().min(0).nullable(),
  // true = Nachfuellung (ohne Spule), false = Filament mit Spule; relevant fuer ungeoeffnete Spulen.
  isRefill: z.boolean(),
  purchasedAt: z.coerce.date().nullable(),
  location: z.string().max(60).nullable(),
  note: z.string().max(500).nullable(),
  // Werte der Admin-definierten Zusatzfelder (Schluessel = Definitions-ID), bereits gegen die Definitionen geprueft.
  customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]).nullable()),
  // null = ungeoeffnet (siehe schema.prisma-Kommentar auf Spool.openedAt fuer die Ausloeser).
  openedAt: z.coerce.date().nullable(),
  // Archiviert = nicht mehr im Bestand, aber im Verbrauch weiter gezaehlt. Nur ueber die Archiv-Routen aenderbar.
  archivedAt: z.coerce.date().nullable(),
  // TRANSFERRED = in eine andere Installation verschoben (laesst sich nicht wiederherstellen)
  archiveReason: z.enum(["MANUAL", "CLOUD_REMOVED", "TRANSFERRED"]).nullable(),
  createdAt: z.coerce.date(),
  // Letzte inhaltliche Aenderung (manuell oder durch Cloud-Sync/Druckverbrauch mit echter Wertaenderung); vom
  // Server verwaltet, nie vom Client setzbar. null = noch nie geaendert - die Oberflaeche faellt dann auf
  // createdAt zurueck (siehe effectiveLastModifiedAt in spoolFilter.ts).
  lastModifiedAt: z.coerce.date().nullable()
});
export type Spool = z.infer<typeof spoolSchema>;

// Beim Anlegen ist das Lager Pflicht; beim Aendern optional (Angabe = in dieses Lager verschieben). customFields
// ist hier nur roh (unbekannte Schluessel erlaubt) - die Route validiert es gegen die bekannten Definitionen
// (Whitelist, siehe validateCustomFieldValues) und macht daraus die geprueften Werte oben.
// Gemeinsame Felder fuer Anlegen und Aendern OHNE Standardwerte. Zod 4 wendet default() auch nach partial() an - ein PATCH
// ohne note/isRefill/... wuerde sonst still die gespeicherten Werte zuruecksetzen. Deshalb haengen die Standardwerte nur am Anlegen.
const spoolInputBaseSchema = spoolSchema
  .omit({
    id: true,
    createdAt: true,
    photoUrl: true,
    inventoryId: true,
    archivedAt: true,
    archiveReason: true,
    customFields: true,
    colorHex2: true,
    note: true,
    tareWeightG: true,
    openedAt: true,
    lastModifiedAt: true
  })
  .extend({
    inventoryId: z.string().uuid(),
    colorHex2: hexColor.nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    isRefill: z.boolean().optional(),
    tareWeightG: z.number().int().min(0).nullable().optional(),
    customFields: rawCustomFieldValuesSchema.optional(),
    // Eine manuell angelegte Spule ist standardmaessig ungeoeffnet; true = diese Spule ist schon angebrochen
    // (z.B. bestehender Lagerbestand wird nur nachgetragen). Kein echtes Spool-Feld - die Route macht daraus openedAt.
    alreadyOpened: z.boolean().optional()
  });

// Neuere, optionale Felder: weglassen ist beim Anlegen gleichbedeutend mit "kein Wert" (Abwaertskompatibilitaet).
export const createSpoolInputSchema = spoolInputBaseSchema.extend({
  colorHex2: spoolInputBaseSchema.shape.colorHex2.default(null),
  note: spoolInputBaseSchema.shape.note.default(null),
  isRefill: spoolInputBaseSchema.shape.isRefill.default(false),
  tareWeightG: spoolInputBaseSchema.shape.tareWeightG.default(null),
  customFields: spoolInputBaseSchema.shape.customFields.default({}),
  alreadyOpened: spoolInputBaseSchema.shape.alreadyOpened.default(false)
});
export type CreateSpoolInput = z.infer<typeof createSpoolInputSchema>;

export const updateSpoolInputSchema = spoolInputBaseSchema.omit({ alreadyOpened: true }).partial();
export type UpdateSpoolInput = z.infer<typeof updateSpoolInputSchema>;

export const spoolWithRelationsSchema = spoolSchema.extend({
  materialName: z.string(),
  manufacturerName: z.string(),
  inventoryName: z.string().nullable()
});
export type SpoolWithRelations = z.infer<typeof spoolWithRelationsSchema>;

// Zuletzt eingetragener Kaufpreis je Hersteller + Material + Art (Nachfuellung/mit Spule), unabhaengig von der Farbe -
// Vorbelegung des Preisfelds beim Anlegen einer neuen Spule.
export const spoolPriceSuggestionSchema = z.object({
  manufacturerId: z.string().uuid(),
  materialId: z.string().uuid(),
  isRefill: z.boolean(),
  priceCents: z.number().int().min(0)
});
export type SpoolPriceSuggestion = z.infer<typeof spoolPriceSuggestionSchema>;

// Mehrere neue Spulen in einem Schritt (Dialog "Mehrere Spulen"): ein Lager, gemeinsamer Lagerort/"angebrochen", dazu
// Eintraege je Hersteller + Material + Farbe + Lieferform mit Anzahl und Preis. Harte Obergrenzen gegen riesige Anfragen.
export const MAX_BULK_ENTRIES = 100;
export const MAX_BULK_SPOOLS = 200;
export const bulkCreateSpoolsInputSchema = z
  .object({
    inventoryId: z.string().uuid(),
    location: z.string().trim().max(60).nullable().default(null),
    // Kaufdatum der ganzen Bestellung (JJJJ-MM-TT)
    purchasedAt: z.iso.date().nullable().default(null),
    alreadyOpened: z.boolean().default(false),
    items: z
      .array(
        z.object({
          manufacturerId: z.string().uuid(),
          materialId: z.string().uuid(),
          colorName: z.string().trim().min(1).max(60),
          colorHex: hexColor.nullable().default(null),
          isRefill: z.boolean().default(false),
          initialWeightG: z.number().int().positive().max(100_000),
          purchasePriceCents: z.number().int().min(0).max(1_000_000).nullable().default(null),
          count: z.number().int().min(1).max(50)
        })
      )
      .min(1)
      .max(MAX_BULK_ENTRIES)
  })
  .refine((input) => input.items.reduce((sum, item) => sum + item.count, 0) <= MAX_BULK_SPOOLS, {
    message: `Höchstens ${MAX_BULK_SPOOLS} Spulen auf einmal.`
  });
export type BulkCreateSpoolsInput = z.infer<typeof bulkCreateSpoolsInputSchema>;

export const LOW_STOCK_THRESHOLD_RATIO = 0.15;

// Archivierte Spulen in Listen: ausblenden (Standard), mit anzeigen oder nur diese.
export const spoolArchiveFilterSchema = z.enum(["exclude", "include", "only"]);
export type SpoolArchiveFilter = z.infer<typeof spoolArchiveFilterSchema>;
