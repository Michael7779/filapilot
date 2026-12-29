import type { BulkSpoolStateAction, BulkSpoolStateInput } from "@filapilot/shared";
import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/apiResult.js";
import { describeSpool } from "../lib/auditSnapshots.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { assertNotInTransfer } from "./transferLock.js";

const SPOOL_INCLUDE = { material: true, manufacturer: true, inventory: true } as const;
type SpoolRow = Prisma.SpoolGetPayload<{ include: typeof SPOOL_INCLUDE }>;

interface StateAction {
  // Nur diese Spulen aendern sich; die uebrigen sind schon in dem Zustand.
  applies: (spool: SpoolRow) => boolean;
  data: (now: Date) => Prisma.SpoolUpdateManyMutationInput;
  event: string;
}

// Dieselben Regeln und Protokoll-Texte wie die Aktionen einer einzelnen Spule (routes/spoolLifecycle.ts).
const ACTIONS: Record<BulkSpoolStateAction, StateAction> = {
  markOpened: { applies: (spool) => spool.openedAt === null, data: (now) => ({ openedAt: now }), event: "als geöffnet markiert" },
  archive: { applies: (spool) => spool.archivedAt === null, data: (now) => ({ archivedAt: now, archiveReason: "MANUAL" }), event: "archiviert" },
  unarchive: { applies: (spool) => spool.archivedAt !== null, data: () => ({ archivedAt: null, archiveReason: null }), event: "wiederhergestellt" }
};

// Die Rolle EDITOR im Lager prueft die Route. Gehoert auch nur eine Spule nicht zu diesem Lager, wird nichts geaendert.
export async function bulkSetSpoolState(input: BulkSpoolStateInput, actor: AuditActor): Promise<number> {
  const action = ACTIONS[input.action];
  const changed = await prisma.$transaction(async (tx) => {
    const spools = await tx.spool.findMany({ where: { id: { in: input.spoolIds }, inventoryId: input.inventoryId }, include: SPOOL_INCLUDE });
    if (spools.length !== input.spoolIds.length) {
      throw new AppError("NOT_FOUND", "Spule wurde nicht gefunden.");
    }
    spools.forEach(assertNotInTransfer);
    const due = spools.filter((spool) => action.applies(spool));
    const now = new Date();
    await tx.spool.updateMany({ where: { id: { in: due.map((spool) => spool.id) } }, data: { ...action.data(now), lastModifiedAt: now } });
    return due;
  });
  for (const spool of changed) {
    await recordAudit({
      actor,
      action: "EVENT",
      area: "SPOOL",
      entityId: spool.id,
      inventory: { id: spool.inventory.id, name: spool.inventory.name },
      description: `${describeSpool(spool)}: ${action.event}`
    });
  }
  return changed.length;
}
