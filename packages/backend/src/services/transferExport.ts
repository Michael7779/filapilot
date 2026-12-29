import type { Prisma, Transfer } from "@prisma/client";
import { TRANSFER_FORMAT, transferBundleSchema, type TransferBundle, type TransferSpool } from "@filapilot/shared";
import { z } from "zod";
import { prisma } from "../prisma.js";

// Aus einer angelegten Uebergabe das Paket bauen: die Spulen mit allem, was zu ihnen gehoert, und die Stammdaten mit Namen.

export const transferOptionsSchema = z.object({
  wholeInventory: z.boolean(),
  history: z.boolean(),
  sameBambuAccount: z.boolean(),
  printerIds: z.array(z.string())
});
export type TransferOptions = z.infer<typeof transferOptionsSchema>;

export const optionsOf = (transfer: Pick<Transfer, "options">): TransferOptions => transferOptionsSchema.parse(transfer.options);
export const spoolIdsOf = (transfer: Pick<Transfer, "spoolIds">): string[] => z.array(z.string()).parse(transfer.spoolIds);

const WITH_ALL = {
  manufacturer: true,
  material: true,
  weightLogs: { orderBy: { at: "asc" }, take: 5000 },
  printJobs: { orderBy: { startedAt: "asc" }, take: 5000, include: { printer: { select: { name: true, serialNumber: true } } } }
} satisfies Prisma.SpoolInclude;
type SpoolRow = Prisma.SpoolGetPayload<{ include: typeof WITH_ALL }>;

const storedValuesSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));
const iso = (value: Date | null): string | null => value?.toISOString() ?? null;

interface Definition {
  id: string;
  name: string;
  kind: "TEXT" | "NUMBER" | "BOOLEAN" | "DATE";
}

function customFieldsOf(spool: SpoolRow, definitions: Definition[]): TransferSpool["customFields"] {
  const parsed = storedValuesSchema.safeParse(spool.customFields);
  if (!parsed.success) {
    return [];
  }
  return definitions.flatMap((definition) => {
    const value = parsed.data[definition.id];
    return value === undefined || value === "" ? [] : [{ name: definition.name, value }];
  });
}

function toTransferSpool(spool: SpoolRow, definitions: Definition[], options: TransferOptions): TransferSpool {
  return {
    id: spool.id,
    manufacturer: spool.manufacturer.name,
    material: spool.material.name,
    ownMaterial: spool.material.manufacturerId !== null,
    colorName: spool.colorName,
    colorHex: spool.colorHex,
    colorHex2: spool.colorHex2,
    initialWeightG: spool.initialWeightG,
    remainingWeightG: spool.remainingWeightG,
    tareWeightG: spool.tareWeightG,
    note: spool.note,
    customFields: customFieldsOf(spool, definitions),
    purchasePriceCents: spool.purchasePriceCents,
    isRefill: spool.isRefill,
    purchasedAt: iso(spool.purchasedAt),
    location: spool.location,
    // Ohne gemeinsames Bambu-Konto hielte der erste Abgleich beim Empfaenger die Spule fuer in der Cloud geloescht
    bambuCloudId: options.sameBambuAccount ? spool.bambuCloudId : null,
    spoolmanId: spool.spoolmanId,
    openedAt: iso(spool.openedAt),
    archivedAt: iso(spool.archivedAt),
    archiveReason: spool.archiveReason === "TRANSFERRED" ? null : spool.archiveReason,
    createdAt: spool.createdAt.toISOString(),
    lastModifiedAt: iso(spool.lastModifiedAt),
    hasPhoto: spool.photoUrl !== null,
    weightLogs: options.history
      ? spool.weightLogs.map((log) => ({ at: log.at.toISOString(), deltaG: log.deltaG, remainingG: log.remainingG, source: log.source }))
      : [],
    printJobs: options.history
      ? spool.printJobs.map((job) => ({
          printerName: job.printer?.name ?? job.printerName ?? "",
          printerSerial: job.printer?.serialNumber ?? null,
          name: job.name,
          filamentUsedG: job.filamentUsedG,
          costCents: job.costCents,
          succeeded: job.succeeded,
          startedAt: job.startedAt.toISOString(),
          finishedAt: iso(job.finishedAt),
          cloudTaskKey: job.cloudTaskKey
        }))
      : []
  };
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  return [...new Map(items.map((item) => [key(item), item])).values()];
}

export async function buildBundle(transfer: Transfer, sourceName: string): Promise<TransferBundle> {
  const options = optionsOf(transfer);
  const ids = spoolIdsOf(transfer);
  const [spools, definitions, inventory, printers] = await Promise.all([
    prisma.spool.findMany({ where: { id: { in: ids }, transferId: transfer.id }, include: WITH_ALL, orderBy: { createdAt: "asc" } }),
    prisma.customFieldDefinition.findMany({ select: { id: true, name: true, kind: true } }),
    options.wholeInventory && transfer.inventoryId ? prisma.inventory.findUnique({ where: { id: transfer.inventoryId } }) : null,
    prisma.printer.findMany({ where: { id: { in: options.printerIds }, transferredAt: null } })
  ]);
  const used = new Set(spools.flatMap((spool) => customFieldsOf(spool, definitions).map((field) => field.name)));
  return transferBundleSchema.parse({
    format: TRANSFER_FORMAT,
    version: 1,
    transferId: transfer.id,
    sourceName,
    createdAt: transfer.createdAt.toISOString(),
    inventory: inventory
      ? { name: inventory.name, color: inventory.color, defaultLocation: inventory.defaultLocation, tareWeightEnabled: inventory.tareWeightEnabled }
      : null,
    manufacturers: uniqueBy(spools.map((spool) => spool.manufacturer), (entry) => entry.id).map((entry) => ({
      name: entry.name,
      defaultTareWeightG: entry.defaultTareWeightG
    })),
    materials: uniqueBy(spools, (spool) => `${spool.material.id}|${spool.manufacturerId}`).map((spool) => ({
      manufacturer: spool.material.manufacturerId === null ? null : spool.manufacturer.name,
      name: spool.material.name,
      printTempMinC: spool.material.printTempMinC,
      printTempMaxC: spool.material.printTempMaxC,
      bedTempC: spool.material.bedTempC,
      bedTempMaxC: spool.material.bedTempMaxC,
      densityGCm3: spool.material.densityGCm3,
      filamentDiameterMm: spool.material.filamentDiameterMm,
      priceRefillCents: spool.material.priceRefillCents,
      priceWithSpoolCents: spool.material.priceWithSpoolCents
    })),
    customFields: definitions.filter((definition) => used.has(definition.name)).map((definition) => ({ name: definition.name, kind: definition.kind })),
    spools: spools.map((spool) => toTransferSpool(spool, definitions, options)),
    printers: printers.map((printer) => ({
      name: printer.name,
      serialNumber: printer.serialNumber,
      connectionMode: printer.connectionMode,
      ipAddress: printer.ipAddress,
      syncMode: printer.syncMode,
      syncIntervalSeconds: printer.syncIntervalSeconds
    }))
  });
}
