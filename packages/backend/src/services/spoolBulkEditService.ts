import { countNotesTooLong, plannedBulkChanges, type BulkEditData, type BulkEditSpoolsInput } from "@filapilot/shared";
import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/apiResult.js";
import { describeSpool, spoolSnapshot } from "../lib/auditSnapshots.js";
import { omitUndefined } from "../lib/omitUndefined.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { usesTareWeight } from "./tareWeightSetting.js";

const SPOOL_INCLUDE = { material: true, manufacturer: true, inventory: true } as const;
type SpoolRow = Prisma.SpoolGetPayload<{ include: typeof SPOOL_INCLUDE }>;

interface Change {
  before: SpoolRow;
  data: BulkEditData;
}

const FIELDS = ["purchasePriceCents", "location", "tareWeightG", "purchasedAt", "note"] as const;

// Die geplanten Werte in der Form der Datenbankspalten (das Kaufdatum kommt als "JJJJ-MM-TT").
function toColumns({ purchasedAt, ...data }: BulkEditData): Prisma.SpoolUpdateManyMutationInput {
  return { ...omitUndefined(data), ...(purchasedAt === undefined ? {} : { purchasedAt: new Date(`${purchasedAt}T00:00:00.000Z`) }) };
}

// Ein updateMany je Feld und Wert statt eines Schreibzugriffs je Spule (angehaengte Notizen koennen je Spule verschieden sein).
async function writeSpools(tx: Prisma.TransactionClient, changes: Change[], input: BulkEditSpoolsInput): Promise<void> {
  for (const field of FIELDS) {
    const idsByValue = new Map<string | number | null, string[]>();
    for (const { before, data } of changes) {
      const value = data[field];
      if (value !== undefined) {
        idsByValue.set(value, [...(idsByValue.get(value) ?? []), before.id]);
      }
    }
    for (const [value, ids] of idsByValue) {
      await tx.spool.updateMany({ where: { id: { in: ids }, inventoryId: input.inventoryId }, data: toColumns({ [field]: value }) });
    }
  }
  await tx.spool.updateMany({ where: { id: { in: changes.map((change) => change.before.id) } }, data: { lastModifiedAt: new Date() } });
}

// Frueheren Drucken dieser Spulen, die noch keine Kosten haben, den neuen Preis nachtragen; vorhandene Kosten bleiben.
async function fillMissingJobCosts(tx: Prisma.TransactionClient, changes: Change[]): Promise<void> {
  const priced = new Map(changes.flatMap((change) => (change.data.purchasePriceCents === undefined ? [] : [[change.before.id, change]])));
  if (priced.size === 0) {
    return;
  }
  const jobs = await tx.printJob.findMany({ where: { spoolId: { in: [...priced.keys()] }, costCents: null }, select: { id: true, spoolId: true, filamentUsedG: true } });
  const jobIdsByCost = new Map<number, string[]>();
  for (const job of jobs) {
    const change = priced.get(job.spoolId);
    if (change?.data.purchasePriceCents !== undefined) {
      const cost = Math.round((job.filamentUsedG / change.before.initialWeightG) * change.data.purchasePriceCents);
      jobIdsByCost.set(cost, [...(jobIdsByCost.get(cost) ?? []), job.id]);
    }
  }
  for (const [costCents, ids] of jobIdsByCost) {
    await tx.printJob.updateMany({ where: { id: { in: ids } }, data: { costCents } });
  }
}

async function recordChanges(changes: Change[], actor: AuditActor): Promise<void> {
  for (const { before, data } of changes) {
    await recordAudit({
      actor,
      action: "UPDATE",
      area: "SPOOL",
      entityId: before.id,
      inventory: { id: before.inventory.id, name: before.inventory.name },
      description: `${describeSpool(before)} (Massenänderung)`,
      before: spoolSnapshot(before),
      after: spoolSnapshot({ ...before, ...(toColumns(data) as Partial<SpoolRow>) })
    });
  }
}

// Setzt die Angaben in allen ausgewaehlten Spulen (die Rolle EDITOR im Lager prueft die Route). Gehoert auch nur eine Spule nicht zu
// diesem Lager, wird nichts geaendert. Rueckgabe: wie viele Spulen sich wirklich geaendert haben.
export async function bulkEditSpools(input: BulkEditSpoolsInput, actor: AuditActor): Promise<number> {
  const changes = await prisma.$transaction(
    async (tx) => {
      if (input.changes.tareWeightG !== undefined && !(await usesTareWeight(tx, input.inventoryId))) {
        throw new AppError("VALIDATION_ERROR", "Das Leergewicht ist für dieses Lager ausgeschaltet.");
      }
      const spools = await tx.spool.findMany({ where: { id: { in: input.spoolIds }, inventoryId: input.inventoryId }, include: SPOOL_INCLUDE });
      if (spools.length !== input.spoolIds.length) {
        throw new AppError("NOT_FOUND", "Spule wurde nicht gefunden.");
      }
      const tooLong = input.changes.note ? countNotesTooLong(spools, input.changes.note) : 0;
      if (tooLong > 0) {
        throw new AppError("VALIDATION_ERROR", `Die Notiz wäre bei ${tooLong} Spule(n) länger als 500 Zeichen. Es wurde nichts geändert.`);
      }
      const planned = spools.flatMap((before) => {
        const data = plannedBulkChanges(before, input.changes, input.overwrite);
        return Object.keys(data).length > 0 ? [{ before, data }] : [];
      });
      if (planned.length > 0) {
        await writeSpools(tx, planned, input);
        await fillMissingJobCosts(tx, planned);
      }
      return planned;
    },
    { timeout: 30_000 }
  );
  await recordChanges(changes, actor);
  return changes.length;
}
