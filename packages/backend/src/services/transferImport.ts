import { Prisma, type User, type WeightLogSource } from "@prisma/client";
import type { AcceptTransferInput, TransferBundle, TransferPreview, TransferResult, TransferSpool, TransferTarget } from "@filapilot/shared";
import { z } from "zod";
import { AppError } from "../lib/apiResult.js";
import { logger } from "../logger.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { ensureManufacturer, ensureMaterial, findManufacturerByName, findMaterialByName } from "./catalogMatch.js";
import { findInventoryRole, requireInventoryRole, roleAtLeast } from "./inventoryAccess.js";
import { connectPrinter } from "./printerRuntime.js";
import { getSettings } from "./settingsService.js";

// Ein Paket beim Empfaenger einspielen: Stammdaten ueber den Namen zuordnen (Fehlendes anlegen), Spulen mit ihrer Kennung
// uebernehmen. Dieselbe Uebergabe zweimal aendert nichts.

type Actor = Pick<User, "id" | "role" | "username">;
type Tx = Prisma.TransactionClient;

export interface ImportSource {
  // null = aus einer Datei
  connectionId: string | null;
  peerName: string | null;
}

const resultSchema = z.object({
  inventoryId: z.string().nullable(),
  photoSpoolIds: z.array(z.string()),
  imported: z.number(),
  skipped: z.number(),
  printers: z.number()
});

export async function completedImport(transferId: string): Promise<TransferResult | null> {
  const row = await prisma.transfer.findUnique({ where: { id_direction: { id: transferId, direction: "IN" } } });
  return row?.status === "COMPLETED" ? { transferId, ...resultSchema.parse(row.options) } : null;
}

const fieldKey = (name: string): string => name.trim().toLowerCase();

async function missingCatalog(bundle: TransferBundle): Promise<Pick<TransferPreview, "newManufacturers" | "newMaterials" | "newCustomFields">> {
  const newManufacturers: string[] = [];
  const newMaterials: string[] = [];
  const manufacturerIds = new Map<string, string>();
  for (const manufacturer of bundle.manufacturers) {
    const found = await findManufacturerByName(prisma, manufacturer.name);
    if (found) {
      manufacturerIds.set(fieldKey(manufacturer.name), found.id);
    } else {
      newManufacturers.push(manufacturer.name);
    }
  }
  for (const material of bundle.materials) {
    const manufacturerId = material.manufacturer === null ? null : (manufacturerIds.get(fieldKey(material.manufacturer)) ?? null);
    const known = material.manufacturer === null || manufacturerId !== null;
    if (!known || !(await findMaterialByName(prisma, material.name, manufacturerId))) {
      newMaterials.push(material.manufacturer === null ? material.name : `${material.manufacturer} ${material.name}`);
    }
  }
  const definitions = await prisma.customFieldDefinition.findMany({ select: { name: true, kind: true } });
  const newCustomFields = bundle.customFields
    .filter((field) => !definitions.some((definition) => fieldKey(definition.name) === fieldKey(field.name) && definition.kind === field.kind))
    .map((field) => field.name);
  return { newManufacturers, newMaterials, newCustomFields };
}

export async function previewImport(user: Actor, bundle: TransferBundle): Promise<TransferPreview> {
  const [existing, printers, done, catalog] = await Promise.all([
    prisma.spool.findMany({ where: { id: { in: bundle.spools.map((spool) => spool.id) } }, select: { archiveReason: true } }),
    prisma.printer.findMany({ where: { serialNumber: { in: bundle.printers.map((printer) => printer.serialNumber) }, transferredAt: null }, select: { serialNumber: true } }),
    completedImport(bundle.transferId),
    missingCatalog(bundle)
  ]);
  const taken = new Set(printers.map((printer) => printer.serialNumber));
  const returning = existing.filter((spool) => spool.archiveReason === "TRANSFERRED").length;
  return {
    id: bundle.transferId,
    sourceName: bundle.sourceName,
    inventoryName: bundle.inventory?.name ?? null,
    spoolCount: bundle.spools.length,
    photoCount: bundle.spools.filter((spool) => spool.hasPhoto).length,
    historyCount: bundle.spools.reduce((sum, spool) => sum + spool.weightLogs.length + spool.printJobs.length, 0),
    alreadyImported: done !== null,
    existingSpools: existing.length - returning,
    returningSpools: returning,
    ...catalog,
    canCreateCustomFields: user.role === "ADMIN",
    printers: bundle.printers.map((printer) => ({ name: printer.name, exists: taken.has(printer.serialNumber) }))
  };
}

async function targetInventory(tx: Tx, user: Actor, bundle: TransferBundle, target: TransferTarget): Promise<{ id: string; name: string; tareWeightEnabled: boolean }> {
  const select = { id: true, name: true, tareWeightEnabled: true } as const;
  if ("inventoryId" in target) {
    return tx.inventory.findUniqueOrThrow({ where: { id: target.inventoryId }, select });
  }
  const name = target.newInventoryName;
  if (await tx.inventory.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true } })) {
    throw new AppError("CONFLICT", "Ein Lager mit diesem Namen gibt es schon.");
  }
  const settings = bundle.inventory;
  return tx.inventory.create({
    data: {
      name,
      ...(settings ? { color: settings.color, defaultLocation: settings.defaultLocation, tareWeightEnabled: settings.tareWeightEnabled } : {}),
      members: { create: { userId: user.id, role: "OWNER" } }
    },
    select
  });
}

// Kennungen der Stammdaten in DIESER Installation, je Spule
async function catalogIds(tx: Tx, bundle: TransferBundle): Promise<(spool: TransferSpool) => { manufacturerId: string; materialId: string }> {
  const manufacturers = new Map<string, string>();
  for (const name of new Set(bundle.spools.map((spool) => spool.manufacturer))) {
    const known = bundle.manufacturers.find((entry) => fieldKey(entry.name) === fieldKey(name));
    manufacturers.set(name, (await ensureManufacturer(tx, name, known?.defaultTareWeightG ?? null)).id);
  }
  const keyOf = (spool: TransferSpool): string => JSON.stringify([spool.manufacturer, spool.material, spool.ownMaterial]);
  const materials = new Map<string, string>();
  for (const spool of bundle.spools) {
    if (materials.has(keyOf(spool))) {
      continue;
    }
    const owner = spool.ownMaterial ? fieldKey(spool.manufacturer) : null;
    const details = bundle.materials.find(
      (entry) => fieldKey(entry.name) === fieldKey(spool.material) && (entry.manufacturer === null ? null : fieldKey(entry.manufacturer)) === owner
    );
    if (!details) {
      throw new AppError("VALIDATION_ERROR", "Im Paket fehlen Angaben zu einem Material.");
    }
    const manufacturerId = spool.ownMaterial ? (manufacturers.get(spool.manufacturer) ?? null) : null;
    materials.set(keyOf(spool), (await ensureMaterial(tx, details, manufacturerId)).id);
  }
  return (spool) => ({ manufacturerId: manufacturers.get(spool.manufacturer) ?? "", materialId: materials.get(keyOf(spool)) ?? "" });
}

// Zusatzfelder ueber Name und Art; neu anlegen duerfen sie nur Admins, sonst wandern die Werte in die Notiz.
async function customFieldMapper(tx: Tx, user: Actor, bundle: TransferBundle): Promise<(spool: TransferSpool) => { customFields: Prisma.InputJsonObject; note: string | null }> {
  const definitions = await tx.customFieldDefinition.findMany({ select: { id: true, name: true, kind: true } });
  const ids = new Map<string, string>();
  for (const field of bundle.customFields) {
    const found = definitions.find((definition) => fieldKey(definition.name) === fieldKey(field.name));
    if (found) {
      if (found.kind === field.kind) {
        ids.set(fieldKey(field.name), found.id);
      }
    } else if (user.role === "ADMIN") {
      const created = await tx.customFieldDefinition.create({ data: { name: field.name, kind: field.kind, required: false }, select: { id: true } });
      ids.set(fieldKey(field.name), created.id);
    }
  }
  return (spool) => {
    const values: Record<string, string | number | boolean> = {};
    const rest: string[] = [];
    for (const field of spool.customFields) {
      const id = ids.get(fieldKey(field.name));
      if (id) {
        values[id] = field.value;
      } else {
        rest.push(`${field.name}: ${String(field.value)}`);
      }
    }
    return { customFields: values, note: [spool.note, ...rest].filter(Boolean).join("\n") || null };
  };
}

const asDate = (value: string | null): Date | null => (value === null ? null : new Date(value));
const sourceSchema = z.enum(["PRINT", "MANUAL", "CLOUD_IMPORT", "CLOUD_SYNC", "WEIGHED", "SPOOLMAN_IMPORT"]);
const logSource = (value: string): WeightLogSource => sourceSchema.catch("MANUAL").parse(value);

// Verlauf mitnehmen; bei zurueckkehrenden Spulen ohne die Eintraege, die hier noch liegen.
async function importHistory(tx: Tx, spool: TransferSpool, inventoryId: string, printerIds: Map<string, string>): Promise<void> {
  const [logs, jobs] = await Promise.all([
    tx.spoolWeightLog.findMany({ where: { spoolId: spool.id }, select: { at: true } }),
    tx.printJob.findMany({ where: { spoolId: spool.id }, select: { startedAt: true, name: true } })
  ]);
  const knownLogs = new Set(logs.map((log) => log.at.toISOString()));
  const knownJobs = new Set(jobs.map((job) => `${job.startedAt.toISOString()}|${job.name}`));
  const newLogs = spool.weightLogs.filter((log) => !knownLogs.has(new Date(log.at).toISOString()));
  if (newLogs.length > 0) {
    await tx.spoolWeightLog.createMany({
      data: newLogs.map((log) => ({
        spoolId: spool.id,
        inventoryId,
        at: new Date(log.at),
        deltaG: log.deltaG,
        remainingG: log.remainingG,
        source: logSource(log.source)
      }))
    });
  }
  const newJobs = spool.printJobs.filter((job) => !knownJobs.has(`${new Date(job.startedAt).toISOString()}|${job.name}`));
  if (newJobs.length > 0) {
    await tx.printJob.createMany({
      data: newJobs.map((job) => ({
        spoolId: spool.id,
        inventoryId,
        printerId: job.printerSerial ? (printerIds.get(job.printerSerial) ?? null) : null,
        printerName: job.printerName,
        name: job.name,
        filamentUsedG: job.filamentUsedG,
        costCents: job.costCents,
        succeeded: job.succeeded,
        startedAt: new Date(job.startedAt),
        finishedAt: asDate(job.finishedAt),
        cloudTaskKey: job.cloudTaskKey
      }))
    });
  }
}

// Ohne Zugangscode: der Drucker ist angelegt und wird verbunden, sobald der Code nachgetragen ist.
async function importPrinters(tx: Tx, bundle: TransferBundle, inventoryId: string): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const printer of bundle.printers) {
    const existing = await tx.printer.findUnique({ where: { serialNumber: printer.serialNumber }, select: { id: true, transferredAt: true } });
    if (existing && !existing.transferredAt) {
      continue;
    }
    const data = { ...printer, inventoryId, transferredAt: null, historyFrom: new Date() };
    const saved = existing
      ? await tx.printer.update({ where: { id: existing.id }, data, select: { id: true } })
      : await tx.printer.create({ data, select: { id: true } });
    ids.set(printer.serialNumber, saved.id);
  }
  return ids;
}

interface Written {
  imported: string[];
  skipped: number;
}

async function writeSpools(
  tx: Tx,
  user: Actor,
  bundle: TransferBundle,
  inventory: { id: string; tareWeightEnabled: boolean },
  printerIds: Map<string, string>
): Promise<Written> {
  const idsOf = await catalogIds(tx, bundle);
  const fieldsOf = await customFieldMapper(tx, user, bundle);
  const existing = new Map(
    (
      await tx.spool.findMany({ where: { id: { in: bundle.spools.map((spool) => spool.id) } }, select: { id: true, inventoryId: true, archiveReason: true } })
    ).map((spool) => [spool.id, spool])
  );
  // Eine Cloud-Kennung, die hier schon eine Spule fuehrt (gemeinsames Bambu-Konto), wird nicht doppelt vergeben
  const cloudIds = bundle.spools.flatMap((spool) => (spool.bambuCloudId ? [spool.bambuCloudId] : []));
  const usedCloudIds = new Set(
    (await tx.spool.findMany({ where: { bambuCloudId: { in: cloudIds }, archivedAt: null }, select: { bambuCloudId: true } })).map((spool) => spool.bambuCloudId)
  );
  const written: Written = { imported: [], skipped: 0 };
  for (const spool of bundle.spools) {
    const known = existing.get(spool.id);
    if (known && known.archiveReason !== "TRANSFERRED") {
      written.skipped += 1;
      continue;
    }
    const data = {
      inventoryId: inventory.id,
      ...idsOf(spool),
      ...fieldsOf(spool),
      colorName: spool.colorName,
      colorHex: spool.colorHex,
      colorHex2: spool.colorHex2,
      initialWeightG: spool.initialWeightG,
      remainingWeightG: spool.remainingWeightG,
      tareWeightG: inventory.tareWeightEnabled ? spool.tareWeightG : null,
      purchasePriceCents: spool.purchasePriceCents,
      isRefill: spool.isRefill,
      purchasedAt: asDate(spool.purchasedAt),
      location: spool.location,
      bambuCloudId: spool.bambuCloudId && !usedCloudIds.has(spool.bambuCloudId) ? spool.bambuCloudId : null,
      bambuAccountInventoryId: null,
      spoolmanId: spool.spoolmanId,
      openedAt: asDate(spool.openedAt),
      archivedAt: asDate(spool.archivedAt),
      archiveReason: spool.archivedAt === null ? null : (spool.archiveReason ?? "MANUAL"),
      transferId: null,
      photoUrl: null,
      createdAt: new Date(spool.createdAt),
      lastModifiedAt: new Date()
    };
    if (known) {
      await tx.spool.update({ where: { id: spool.id }, data });
    } else {
      await tx.spool.create({ data: { id: spool.id, ...data } });
    }
    await importHistory(tx, spool, inventory.id, printerIds);
    written.imported.push(spool.id);
  }
  return written;
}

// Rechte vor dem Einspielen: ins Ziel-Lager schreiben duerfen, Drucker nur als Besitzer, zurueckkehrende Spulen nur dort, wo ihr
// alter Eintrag liegt.
async function assertMayImport(user: Actor, bundle: TransferBundle, input: AcceptTransferInput): Promise<void> {
  if (new Set(bundle.spools.map((spool) => spool.id)).size !== bundle.spools.length) {
    throw new AppError("VALIDATION_ERROR", "Eine Spule steht zweimal im Paket.");
  }
  if ("inventoryId" in input.target) {
    const needed = input.takePrinters && bundle.printers.length > 0 ? "OWNER" : "EDITOR";
    await requireInventoryRole(user, input.target.inventoryId, needed);
  }
  const returning = await prisma.spool.findMany({
    where: { id: { in: bundle.spools.map((spool) => spool.id) }, archiveReason: "TRANSFERRED" },
    select: { inventoryId: true },
    distinct: ["inventoryId"]
  });
  for (const { inventoryId } of returning) {
    const role = await findInventoryRole(user, inventoryId);
    if (!role || !roleAtLeast(role, "EDITOR")) {
      throw new AppError("FORBIDDEN", "Im Paket sind Spulen, die früher aus einem Lager abgegeben wurden, das du nicht bearbeiten darfst.");
    }
  }
}

export async function importBundle(
  user: Actor,
  bundle: TransferBundle,
  input: AcceptTransferInput,
  source: ImportSource,
  actor: AuditActor
): Promise<TransferResult> {
  const done = await completedImport(bundle.transferId);
  if (done) {
    return done;
  }
  await assertMayImport(user, bundle, input);
  const photosAllowed = (await getSettings()).photoUploadEnabled;
  const outcome = await prisma.$transaction(
    async (tx) => {
      const inventory = await targetInventory(tx, user, bundle, input.target);
      const printerIds = input.takePrinters ? await importPrinters(tx, bundle, inventory.id) : new Map<string, string>();
      const written = await writeSpools(tx, user, bundle, inventory, printerIds);
      const imported = new Set(written.imported);
      const result = {
        inventoryId: inventory.id,
        photoSpoolIds: photosAllowed ? bundle.spools.filter((spool) => spool.hasPhoto && imported.has(spool.id)).map((spool) => spool.id) : [],
        imported: written.imported.length,
        skipped: written.skipped,
        printers: printerIds.size
      };
      const row = {
        status: "COMPLETED" as const,
        connectionId: source.connectionId,
        peerName: source.peerName ?? bundle.sourceName,
        inventoryId: inventory.id,
        inventoryName: inventory.name,
        spoolCount: written.imported.length,
        spoolIds: written.imported,
        options: result,
        payload: Prisma.DbNull,
        completedAt: new Date()
      };
      await tx.transfer.upsert({
        where: { id_direction: { id: bundle.transferId, direction: "IN" } },
        create: { ...row, id: bundle.transferId, direction: "IN", createdByName: user.username, createdByUserId: user.id },
        update: row
      });
      return { result, printerIds: [...printerIds.values()], inventory };
    },
    { timeout: 120_000 }
  );
  await connectImported(outcome.printerIds);
  await recordAudit({
    actor,
    action: "EVENT",
    area: "SPOOL",
    inventory: { id: outcome.inventory.id, name: outcome.inventory.name },
    description: `${outcome.result.imported} Spulen aus „${source.peerName ?? bundle.sourceName}“ übernommen (Lager „${outcome.inventory.name}“)`
  });
  return { transferId: bundle.transferId, ...outcome.result };
}

async function connectImported(printerIds: string[]): Promise<void> {
  const printers = await prisma.printer.findMany({ where: { id: { in: printerIds } } });
  for (const printer of printers) {
    try {
      connectPrinter(printer);
    } catch (err) {
      logger.warn("Uebernommener Drucker konnte nicht verbunden werden", { printerId: printer.id, err });
    }
  }
}
