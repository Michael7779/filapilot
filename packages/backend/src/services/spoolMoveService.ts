import type { Prisma } from "@prisma/client";
import type { MoveSelectedSpoolsInput } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";
import { describeSpool, spoolSnapshot } from "../lib/auditSnapshots.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { linkedInventoryIds, printersOfInventories } from "./printerSharing.js";
import { assertInventoryNotInTransfer, assertNotInTransfer } from "./transferLock.js";

type Tx = Prisma.TransactionClient;

const SPOOL_INCLUDE = { material: true, manufacturer: true, inventory: true } as const;

// Alles, was sich beim Wechsel in ein anderes Lager aendern muss. Danach liegen die Spulen im Ziel-Lager.
export async function relocateSpools(tx: Tx, ids: string[], sourceId: string, targetId: string): Promise<void> {
  const chosen = { id: { in: ids } };
  // Cloud-Spulen bleiben dem Bambu-Konto des bisherigen Lagers bekannt (siehe cloudIdsMovedAway)
  await tx.spool.updateMany({ where: { ...chosen, bambuCloudId: { not: null }, bambuAccountInventoryId: null }, data: { bambuAccountInventoryId: sourceId } });
  await tx.spool.updateMany({ where: { ...chosen, bambuAccountInventoryId: targetId }, data: { bambuAccountInventoryId: null } });
  await tx.spool.updateMany({ where: chosen, data: { inventoryId: targetId, lastModifiedAt: new Date() } });
  // Der Gewichtsverlauf zieht mit um, damit die Statistik des Ziel-Lagers stimmt und die des Quell-Lagers nicht doppelt zaehlt
  await tx.spoolWeightLog.updateMany({ where: { spoolId: { in: ids } }, data: { inventoryId: targetId } });
  // Aus dem AMS kommen nur Spulen heraus, deren neues Lager den Drucker nicht nutzt (bei geteilten Druckern bleiben sie im Fach)
  await tx.amsSlotAssignment.deleteMany({ where: { spoolId: { in: ids }, NOT: { printer: printersOfInventories([targetId]) } } });
}

// Welche dieser Cloud-IDs fuehrt schon ein anderes Lager: von hier dorthin verschoben, oder ein Lager, mit dem dieses sich einen
// Drucker teilt (dann ist oft dasselbe Bambu-Konto in beiden verbunden)? Abgleich und Import legen sie nicht noch einmal an - eine
// Rolle gibt es nur einmal. Fremde Lager ohne diese Verbindung zaehlen nie (sie duerfen nichts beeinflussen).
export async function cloudIdsElsewhere(db: Tx, inventoryId: string, cloudIds: string[]): Promise<Set<string>> {
  const linked = await linkedInventoryIds(db, inventoryId);
  const rows = await db.spool.findMany({
    where: { bambuCloudId: { in: cloudIds }, inventoryId: { not: inventoryId }, OR: [{ bambuAccountInventoryId: inventoryId }, { inventoryId: { in: linked } }] },
    select: { bambuCloudId: true }
  });
  return new Set(rows.flatMap((row) => (row.bambuCloudId ? [row.bambuCloudId] : [])));
}

// Verschiebt alle Spulen (auch archivierte) eines Lagers in einer Transaktion.
export async function moveAllSpools(sourceId: string, targetId: string): Promise<number> {
  if (sourceId === targetId) {
    throw new AppError("VALIDATION_ERROR", "Quell- und Ziel-Lager müssen verschieden sein.");
  }
  return prisma.$transaction(
    async (tx) => {
      await assertInventoryNotInTransfer(sourceId, tx);
      const ids = (await tx.spool.findMany({ where: { inventoryId: sourceId }, select: { id: true } })).map((spool) => spool.id);
      await relocateSpools(tx, ids, sourceId, targetId);
      return ids.length;
    },
    { timeout: 30_000 }
  );
}

// Verschiebt ausgewaehlte Spulen (die Rolle EDITOR in beiden Lagern prueft die Route). Gehoert auch nur eine nicht zum
// Quell-Lager, wird nichts verschoben.
export async function moveSelectedSpools(input: MoveSelectedSpoolsInput, actor: AuditActor): Promise<number> {
  const before = await prisma.$transaction(
    async (tx) => {
      const spools = await tx.spool.findMany({ where: { id: { in: input.spoolIds }, inventoryId: input.inventoryId }, include: SPOOL_INCLUDE });
      if (spools.length !== input.spoolIds.length) {
        throw new AppError("NOT_FOUND", "Spule wurde nicht gefunden.");
      }
      spools.forEach(assertNotInTransfer);
      await relocateSpools(tx, input.spoolIds, input.inventoryId, input.targetInventoryId);
      return spools;
    },
    { timeout: 30_000 }
  );
  const after = new Map((await prisma.spool.findMany({ where: { id: { in: input.spoolIds } }, include: SPOOL_INCLUDE })).map((spool) => [spool.id, spool]));
  for (const spool of before) {
    const moved = after.get(spool.id);
    if (moved) {
      await recordAudit({
        actor,
        action: "UPDATE",
        area: "SPOOL",
        entityId: spool.id,
        inventory: { id: moved.inventory.id, name: moved.inventory.name },
        description: `${describeSpool(moved)} (verschoben)`,
        before: spoolSnapshot(spool),
        after: spoolSnapshot(moved)
      });
    }
  }
  return before.length;
}
