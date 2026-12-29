import { z } from "zod";

// Spulen oder ein ganzes Lager in eine andere Installation verschieben. Das Paket ist ueber eine Verbindung und als Datei
// dasselbe; Kennungen von Stammdaten sind je Installation verschieden, deshalb reisen dort die Namen mit.

export const TRANSFER_FORMAT = "filapilot-transfer";
export const MAX_TRANSFER_SPOOLS = 1000;
export const MAX_TRANSFER_PRINTERS = 20;

const name = z.string().trim().min(1).max(200);
const weight = z.number().int().min(0).max(100_000);
const cents = z.number().int().min(0).max(1_000_000).nullable();
const date = z.iso.datetime();
const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .nullable();

export const transferSpoolSchema = z
  .object({
    id: z.string().uuid(),
    manufacturer: name,
    // ownMaterial: das Material gehoert zu diesem Hersteller (sonst ein allgemeines)
    material: name,
    ownMaterial: z.boolean(),
    colorName: z.string().max(200),
    colorHex: hex,
    colorHex2: hex,
    initialWeightG: weight,
    remainingWeightG: weight,
    tareWeightG: weight.nullable(),
    note: z.string().max(5000).nullable(),
    customFields: z.array(z.object({ name, value: z.union([z.string().max(2000), z.number(), z.boolean()]) }).strict()).max(50),
    purchasePriceCents: cents,
    isRefill: z.boolean(),
    purchasedAt: date.nullable(),
    location: z.string().max(500).nullable(),
    bambuCloudId: z.string().max(100).nullable(),
    spoolmanId: z.string().max(100).nullable(),
    openedAt: date.nullable(),
    archivedAt: date.nullable(),
    archiveReason: z.enum(["MANUAL", "CLOUD_REMOVED"]).nullable(),
    createdAt: date,
    lastModifiedAt: date.nullable(),
    hasPhoto: z.boolean(),
    weightLogs: z
      .array(z.object({ at: date, deltaG: z.number().int(), remainingG: z.number().int(), source: z.string().max(30) }).strict())
      .max(5000),
    printJobs: z
      .array(
        z
          .object({
            printerName: z.string().max(100),
            printerSerial: z.string().max(100).nullable(),
            name: z.string().max(500),
            filamentUsedG: z.number().min(0),
            costCents: cents,
            succeeded: z.boolean(),
            startedAt: date,
            finishedAt: date.nullable(),
            cloudTaskKey: z.string().max(100).nullable()
          })
          .strict()
      )
      .max(5000)
  })
  .strict();
export type TransferSpool = z.infer<typeof transferSpoolSchema>;

const temperature = z.number().int().min(0).max(1000);

export const transferBundleSchema = z
  .object({
    format: z.literal(TRANSFER_FORMAT),
    version: z.literal(1),
    transferId: z.string().uuid(),
    sourceName: name,
    createdAt: date,
    // Nur bei ganzem Lager
    inventory: z
      .object({ name, color: z.string().max(20), defaultLocation: z.string().max(200).nullable(), tareWeightEnabled: z.boolean() })
      .strict()
      .nullable(),
    manufacturers: z.array(z.object({ name, defaultTareWeightG: weight.nullable() }).strict()).max(500),
    materials: z
      .array(
        z
          .object({
            manufacturer: name.nullable(),
            name,
            printTempMinC: temperature,
            printTempMaxC: temperature,
            bedTempC: temperature.nullable(),
            bedTempMaxC: temperature.nullable(),
            densityGCm3: z.number().min(0).max(100).nullable(),
            filamentDiameterMm: z.number().min(0).max(10),
            priceRefillCents: cents,
            priceWithSpoolCents: cents
          })
          .strict()
      )
      .max(2000),
    customFields: z.array(z.object({ name, kind: z.enum(["TEXT", "NUMBER", "BOOLEAN", "DATE"]) }).strict()).max(50),
    spools: z.array(transferSpoolSchema).max(MAX_TRANSFER_SPOOLS),
    // Ohne Zugangscodes: die werden beim Empfaenger neu eingegeben
    printers: z
      .array(
        z
          .object({
            name,
            serialNumber: z.string().min(1).max(100),
            connectionMode: z.enum(["LOCAL", "CLOUD"]),
            ipAddress: z.string().max(100).nullable(),
            syncMode: z.enum(["LIVE", "PERIODIC"]),
            syncIntervalSeconds: z.number().int().min(1).max(86_400)
          })
          .strict()
      )
      .max(MAX_TRANSFER_PRINTERS)
  })
  .strict();
export type TransferBundle = z.infer<typeof transferBundleSchema>;

export const createTransferInputSchema = z
  .object({
    inventoryId: z.string().uuid(),
    // null = das ganze Lager
    spoolIds: z.array(z.string().uuid()).min(1).max(MAX_TRANSFER_SPOOLS).nullable(),
    // null = per Datei
    connectionId: z.string().uuid().nullable(),
    history: z.boolean(),
    // Beide Installationen nutzen dasselbe Bambu-Konto: die Kennungen der Cloud-Spulen bleiben erhalten
    sameBambuAccount: z.boolean(),
    printerIds: z.array(z.string().uuid()).max(MAX_TRANSFER_PRINTERS)
  })
  .strict();
export type CreateTransferInput = z.infer<typeof createTransferInputSchema>;

export const transferViewSchema = z.object({
  id: z.string().uuid(),
  direction: z.enum(["OUT", "IN"]),
  status: z.enum(["PENDING", "COMPLETED", "CANCELLED", "REJECTED"]),
  connectionId: z.string().uuid().nullable(),
  peerName: z.string().nullable(),
  inventoryName: z.string(),
  spoolCount: z.number().int(),
  wholeInventory: z.boolean(),
  createdByName: z.string(),
  createdAt: z.coerce.date(),
  completedAt: z.coerce.date().nullable()
});
export type TransferView = z.infer<typeof transferViewSchema>;

export const transferTargetSchema = z.union([
  z.object({ inventoryId: z.string().uuid() }).strict(),
  z.object({ newInventoryName: name }).strict()
]);
export type TransferTarget = z.infer<typeof transferTargetSchema>;

export const acceptTransferInputSchema = z.object({ target: transferTargetSchema, takePrinters: z.boolean() }).strict();
export type AcceptTransferInput = z.infer<typeof acceptTransferInputSchema>;

export const importTransferInputSchema = acceptTransferInputSchema.extend({ bundle: transferBundleSchema }).strict();
export type ImportTransferInput = z.infer<typeof importTransferInputSchema>;

export const transferPreviewSchema = z.object({
  id: z.string().uuid(),
  sourceName: z.string(),
  inventoryName: z.string().nullable(),
  spoolCount: z.number().int(),
  photoCount: z.number().int(),
  historyCount: z.number().int(),
  alreadyImported: z.boolean(),
  // Spulen, die es hier schon gibt (werden uebersprungen) bzw. die zurueckkommen (ihr alter Eintrag lebt wieder auf)
  existingSpools: z.number().int(),
  returningSpools: z.number().int(),
  newManufacturers: z.array(z.string()),
  newMaterials: z.array(z.string()),
  newCustomFields: z.array(z.string()),
  canCreateCustomFields: z.boolean(),
  printers: z.array(z.object({ name: z.string(), exists: z.boolean() }))
});
export type TransferPreview = z.infer<typeof transferPreviewSchema>;

export const transferResultSchema = z.object({
  transferId: z.string().uuid(),
  inventoryId: z.string().uuid().nullable(),
  // Kennungen der Spulen, deren Foto noch uebertragen werden muss
  photoSpoolIds: z.array(z.string().uuid()),
  imported: z.number().int(),
  skipped: z.number().int(),
  printers: z.number().int()
});
export type TransferResult = z.infer<typeof transferResultSchema>;
