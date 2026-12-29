import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";

// Waehrend Spulen in eine andere Installation verschoben werden, darf sich an ihnen nichts mehr aendern - sonst ginge die
// Aenderung verloren. Danach bleibt ein Eintrag "abgegeben" zurueck, der ebenfalls nicht mehr bearbeitet wird.

const LOCKED = "Die Spule wird gerade in eine andere Installation übertragen. Warte, bis das abgeschlossen ist, oder brich es ab.";
const GONE = "Die Spule wurde an eine andere Installation abgegeben.";

export interface LockableSpool {
  transferId: string | null;
  archiveReason: string | null;
}

export function assertNotInTransfer(spool: LockableSpool): void {
  if (spool.transferId !== null) {
    throw new AppError("CONFLICT", LOCKED);
  }
  if (spool.archiveReason === "TRANSFERRED") {
    throw new AppError("CONFLICT", GONE);
  }
}

// Spulen, die bearbeitet werden duerfen (fuer Abfragen der automatischen Ablaeufe)
export const NOT_IN_TRANSFER = {
  transferId: null,
  OR: [{ archiveReason: null }, { archiveReason: { not: "TRANSFERRED" } }]
} satisfies Prisma.SpoolWhereInput;

export async function assertInventoryNotInTransfer(inventoryId: string, db: Pick<Prisma.TransactionClient, "spool"> = prisma): Promise<void> {
  if (await db.spool.findFirst({ where: { inventoryId, transferId: { not: null } }, select: { id: true } })) {
    throw new AppError("CONFLICT", "In diesem Lager läuft gerade ein Verschieben in eine andere Installation.");
  }
}
