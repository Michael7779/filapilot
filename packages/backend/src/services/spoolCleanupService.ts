import { MAX_CLEANUP_MERGES, type CleanupInput, type CleanupOverview, type CleanupSpool } from "@filapilot/shared";
import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/apiResult.js";
import { describeSpool, spoolSnapshot } from "../lib/auditSnapshots.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { noteToAdopt } from "./bambuSpoolMapping.js";
import { deletePhoto, readPhoto, savePhoto } from "./spoolPhotoService.js";
import { rankByColor } from "./unopenedSpoolMatch.js";
import { materialKey } from "./materialNames.js";

const WITH_NAMES = { material: true, manufacturer: true, inventory: true } as const;
type SpoolWithNames = Prisma.SpoolGetPayload<{ include: typeof WITH_NAMES }>;

// Eine unbenutzte Spule ohne Verbindung: ungeoeffnet, oder als geoeffnet markiert (bzw. ins AMS gelegt) und noch voll.
const unused = (): Prisma.SpoolWhereInput => ({
  bambuCloudId: null,
  spoolmanId: null,
  archivedAt: null,
  OR: [{ openedAt: null }, { remainingWeightG: { gte: prisma.spool.fields.initialWeightG } }]
});

function toCleanupSpool(spool: SpoolWithNames): CleanupSpool {
  return {
    spoolId: spool.id,
    colorName: spool.colorName,
    colorHex: spool.colorHex,
    location: spool.location,
    purchasedAt: spool.purchasedAt?.toISOString() ?? null,
    purchasePriceCents: spool.purchasePriceCents,
    createdAt: spool.createdAt.toISOString(),
    initialWeightG: spool.initialWeightG,
    remainingWeightG: spool.remainingWeightG
  };
}

// Nach dem Namen, nicht nach der Material-Zeile: die ungeoeffnete Spule kann unter dem allgemeinen Material gleichen Namens stehen.
const groupOf = (spool: SpoolWithNames): string => `${spool.manufacturerId}:${materialKey(spool.material.name)}`;

// Alle Cloud-Spulen eines Lagers, zu denen eine unbenutzte Spule gleichen Herstellers und Materials mit aehnlicher (oder
// unbekannter) Farbe im selben Lager liegt - mit zwei Abfragen, ohne Nachladen je Spule. Hoechstens so viele Zeilen, wie ein
// Auftrag zusammenfuehren kann.
export async function cleanupOverview(inventoryId: string): Promise<CleanupOverview> {
  const [cloud, unopened] = await Promise.all([
    prisma.spool.findMany({ where: { inventoryId, bambuCloudId: { not: null }, archivedAt: null, transferId: null }, include: WITH_NAMES, orderBy: { createdAt: "asc" } }),
    prisma.spool.findMany({ where: { inventoryId, ...unused(), transferId: null }, include: WITH_NAMES, orderBy: { createdAt: "asc" } })
  ]);
  const byGroup = new Map<string, SpoolWithNames[]>();
  for (const spool of unopened) {
    byGroup.set(groupOf(spool), [...(byGroup.get(groupOf(spool)) ?? []), spool]);
  }
  const rows = cloud.flatMap((spool) => {
    const candidates = rankByColor(byGroup.get(groupOf(spool)) ?? [], spool.colorHex);
    if (candidates.length === 0) {
      return [];
    }
    return [
      {
        cloud: { ...toCleanupSpool(spool), label: describeSpool(spool) },
        candidates: candidates.map((candidate) => ({ ...toCleanupSpool(candidate), closeColor: candidate.closeColor }))
      }
    ];
  });
  return { rows: rows.slice(0, MAX_CLEANUP_MERGES) };
}

function fieldsOf(value: Prisma.JsonValue): Prisma.JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
}

// Von Hand Eingetragenes der ungeoeffneten Spule gewinnt; die Cloud liefert Verbindung und Restgewicht und fuellt nur Luecken.
function mergedData(cloud: SpoolWithNames, target: SpoolWithNames): Prisma.SpoolUncheckedUpdateManyInput {
  const note = noteToAdopt(target.note, cloud.note);
  return {
    bambuCloudId: cloud.bambuCloudId,
    bambuAccountInventoryId: cloud.bambuAccountInventoryId,
    remainingWeightG: Math.min(cloud.remainingWeightG, target.initialWeightG),
    openedAt: target.openedAt ?? cloud.openedAt ?? new Date(),
    lastModifiedAt: new Date(),
    location: target.location ?? cloud.location,
    colorHex: target.colorHex ?? cloud.colorHex,
    tareWeightG: target.tareWeightG ?? cloud.tareWeightG,
    purchasePriceCents: target.purchasePriceCents ?? cloud.purchasePriceCents,
    purchasedAt: target.purchasedAt ?? cloud.purchasedAt,
    customFields: { ...fieldsOf(cloud.customFields), ...fieldsOf(target.customFields) },
    ...(note ? { note } : {})
  };
}

function conflict(): AppError {
  return new AppError("CONFLICT", "Diese Spulen lassen sich nicht (mehr) zusammenführen. Bitte die Liste neu laden.");
}

interface Merged {
  cloud: SpoolWithNames;
  before: SpoolWithNames;
  after: SpoolWithNames;
}

// Druckauftraege ohne Kosten bekommen sie aus dem Kaufpreis der verbleibenden Spule.
async function priceMovedJobs(tx: Prisma.TransactionClient, cloudId: string, target: SpoolWithNames): Promise<void> {
  const price = target.purchasePriceCents;
  if (price === null) {
    return;
  }
  const jobs = await tx.printJob.findMany({ where: { spoolId: cloudId, costCents: null }, select: { id: true, filamentUsedG: true } });
  for (const job of jobs) {
    await tx.printJob.update({ where: { id: job.id }, data: { costCents: Math.round((job.filamentUsedG / target.initialWeightG) * price) } });
  }
}

async function mergeOne(tx: Prisma.TransactionClient, inventoryId: string, merge: CleanupInput["merges"][number]): Promise<Merged> {
  const cloud = await tx.spool.findFirst({
    where: { id: merge.cloudSpoolId, inventoryId, bambuCloudId: { not: null }, archivedAt: null, transferId: null },
    include: WITH_NAMES
  });
  const targetWhere = cloud ? { id: merge.targetSpoolId, inventoryId, ...unused(), transferId: null, manufacturerId: cloud.manufacturerId } : null;
  const target = targetWhere ? await tx.spool.findFirst({ where: targetWhere, include: WITH_NAMES }) : null;
  if (!cloud || !target || !targetWhere || groupOf(cloud) !== groupOf(target)) {
    throw conflict();
  }
  // Die Bedingung steht noch einmal in der Schreibabfrage: hat gerade jemand anders das Ziel verbraucht, trifft sie nichts.
  const { count } = await tx.spool.updateMany({ where: targetWhere, data: mergedData(cloud, target) });
  if (count !== 1) {
    throw conflict();
  }
  await priceMovedJobs(tx, cloud.id, target);
  const move = { where: { spoolId: cloud.id }, data: { spoolId: target.id } };
  await tx.printJob.updateMany(move);
  await tx.spoolWeightLog.updateMany(move);
  await tx.amsSlotAssignment.updateMany(move);
  const removed = await tx.spool.deleteMany({ where: { id: cloud.id, inventoryId } });
  if (removed.count !== 1) {
    throw conflict();
  }
  const after = await tx.spool.findUniqueOrThrow({ where: { id: target.id }, include: WITH_NAMES });
  return { cloud, before: target, after };
}

// Das Foto liegt unter der Spulen-ID: hat nur die Cloud-Spule eines, zieht es mit um.
async function movePhoto({ cloud, before }: Merged): Promise<void> {
  if (cloud.photoUrl && !before.photoUrl) {
    const photo = await readPhoto(cloud.id);
    if (photo) {
      await savePhoto(before.id, photo);
      await prisma.spool.update({ where: { id: before.id }, data: { photoUrl: `/api/spools/${before.id}/photo?v=${Date.now()}` } });
    }
  }
  await deletePhoto(cloud.id);
}

async function recordMerge(actor: AuditActor, { cloud, before, after }: Merged): Promise<void> {
  const inventory = { id: before.inventoryId, name: before.inventory.name };
  await recordAudit({
    actor,
    action: "UPDATE",
    area: "SPOOL",
    entityId: before.id,
    inventory,
    description: `${describeSpool(before)}: beim Aufräumen mit der Spule aus der Bambu-Cloud zusammengeführt`,
    before: spoolSnapshot(before),
    after: spoolSnapshot(after)
  });
  await recordAudit({
    actor,
    action: "DELETE",
    area: "SPOOL",
    entityId: cloud.id,
    inventory,
    description: `${describeSpool(cloud)}: doppelte Cloud-Spule beim Aufräumen entfernt (in vorhandene Spule übernommen)`,
    before: spoolSnapshot(cloud)
  });
}

// Fuehrt alle Paare in EINER Transaktion zusammen: ist auch nur eines ungueltig, bleibt alles unveraendert.
export async function mergeSpools(inventoryId: string, input: CleanupInput, actor: AuditActor): Promise<number> {
  const merged = await prisma.$transaction(
    async (tx) => {
      const done: Merged[] = [];
      for (const merge of input.merges) {
        done.push(await mergeOne(tx, inventoryId, merge));
      }
      return done;
    },
    { timeout: 60_000 }
  );
  for (const entry of merged) {
    await movePhoto(entry);
    await recordMerge(actor, entry);
  }
  return merged.length;
}
