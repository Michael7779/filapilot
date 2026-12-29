import { randomUUID } from "node:crypto";
import { Prisma, type PeerConnection, type Transfer, type User } from "@prisma/client";
import { transferViewSchema, type CreateTransferInput, type TransferView } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { requireInventoryRole } from "./inventoryAccess.js";
import { disconnectPrinter } from "./printerRuntime.js";
import { optionsOf, spoolIdsOf } from "./transferExport.js";

// Die Seite des Absenders: Uebergabe anlegen (Spulen sperren), abbrechen und abschliessen.

type Actor = Pick<User, "id" | "role" | "username">;

export function toTransferView(transfer: Transfer): TransferView {
  const wholeInventory = transfer.direction === "OUT" && optionsOf(transfer).wholeInventory;
  return transferViewSchema.parse({ ...transfer, wholeInventory });
}

// Admins sehen alles, andere nur, was sie selbst angestossen haben
export async function listTransfers(user: Actor): Promise<TransferView[]> {
  const rows = await prisma.transfer.findMany({
    where: user.role === "ADMIN" ? {} : { createdByUserId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    omit: { payload: true }
  });
  return rows.map((row) => toTransferView({ ...row, payload: null }));
}

export async function findTransferOrThrow(user: Actor, id: string, direction: "OUT" | "IN"): Promise<Transfer> {
  const row = await prisma.transfer.findUnique({ where: { id_direction: { id, direction } } });
  if (!row || (user.role !== "ADMIN" && row.createdByUserId !== user.id)) {
    throw new AppError("NOT_FOUND", "Übergabe wurde nicht gefunden.");
  }
  return row;
}

// Ueber eine Verbindung darf nur ein Admin etwas verschieben
async function targetConnection(user: Actor, connectionId: string): Promise<PeerConnection> {
  if (user.role !== "ADMIN") {
    throw new AppError("FORBIDDEN", "Über eine Verbindung dürfen nur Admins Spulen verschieben. Als Datei geht es auch so.");
  }
  const connection = await prisma.peerConnection.findUnique({ where: { id: connectionId } });
  if (!connection || !connection.enabled || (connection.direction === "HOST" && !connection.tokenHash)) {
    throw new AppError("NOT_FOUND", "Verbindung wurde nicht gefunden.");
  }
  return connection;
}

export async function createTransfer(user: Actor, input: CreateTransferInput, actor: AuditActor): Promise<Transfer> {
  const whole = input.spoolIds === null;
  await requireInventoryRole(user, input.inventoryId, whole || input.printerIds.length > 0 ? "OWNER" : "EDITOR");
  const connection = input.connectionId ? await targetConnection(user, input.connectionId) : null;
  const inventory = await prisma.inventory.findUniqueOrThrow({ where: { id: input.inventoryId }, select: { id: true, name: true } });
  const id = randomUUID();
  const transfer = await prisma.$transaction(async (tx) => {
    const chosen = { inventoryId: inventory.id, transferId: null, OR: [{ archiveReason: null }, { archiveReason: { not: "TRANSFERRED" as const } }] };
    const spools = await tx.spool.findMany({
      where: { ...chosen, ...(input.spoolIds ? { id: { in: input.spoolIds } } : {}) },
      select: { id: true },
      take: 1001
    });
    if (input.spoolIds && spools.length !== new Set(input.spoolIds).size) {
      throw new AppError("NOT_FOUND", "Mindestens eine Spule gibt es in diesem Lager nicht oder sie wird schon verschoben.");
    }
    if (spools.length > 1000) {
      throw new AppError("VALIDATION_ERROR", "Höchstens 1000 Spulen auf einmal. Wähle sie in mehreren Schritten aus.");
    }
    const printers = await tx.printer.findMany({ where: { id: { in: input.printerIds }, inventoryId: inventory.id, transferredAt: null }, select: { id: true } });
    if (printers.length !== input.printerIds.length) {
      throw new AppError("NOT_FOUND", "Drucker wurde nicht gefunden.");
    }
    if (spools.length === 0 && printers.length === 0) {
      throw new AppError("VALIDATION_ERROR", "Es gibt nichts zu verschieben.");
    }
    const ids = spools.map((spool) => spool.id);
    const locked = await tx.spool.updateMany({ where: { id: { in: ids }, transferId: null }, data: { transferId: id } });
    if (locked.count !== ids.length) {
      throw new AppError("CONFLICT", "Eine dieser Spulen wird gerade schon verschoben.");
    }
    // Eine gesperrte Spule darf im AMS nichts mehr gebucht bekommen
    await tx.amsSlotAssignment.deleteMany({ where: { spoolId: { in: ids } } });
    return tx.transfer.create({
      data: {
        id,
        direction: "OUT",
        connectionId: connection?.id ?? null,
        peerName: connection?.name ?? null,
        inventoryId: inventory.id,
        inventoryName: inventory.name,
        spoolCount: ids.length,
        spoolIds: ids,
        options: { wholeInventory: whole, history: input.history, sameBambuAccount: input.sameBambuAccount, printerIds: input.printerIds },
        createdByName: user.username,
        createdByUserId: user.id
      }
    });
  });
  const way = connection ? "„" + connection.name + "“" : "als Datei";
  await recordAudit({
    actor,
    action: "EVENT",
    area: "SPOOL",
    inventory: { id: inventory.id, name: inventory.name },
    description: `Verschieben von ${transfer.spoolCount} Spulen in eine andere Installation begonnen (${way})`
  });
  return transfer;
}

// Sperre loesen. Nur solange die Uebergabe noch offen ist; die Gegenseite wird vorher gefragt (transferPeer.ts).
export async function releaseTransfer(transfer: Transfer, status: "CANCELLED" | "REJECTED", actor: AuditActor | null): Promise<boolean> {
  const released = await prisma.$transaction(async (tx) => {
    const closed = await tx.transfer.updateMany({
      where: { id: transfer.id, direction: transfer.direction, status: "PENDING" },
      data: { status, completedAt: new Date(), payload: Prisma.DbNull }
    });
    if (closed.count === 1 && transfer.direction === "OUT") {
      await tx.spool.updateMany({ where: { transferId: transfer.id }, data: { transferId: null } });
    }
    return closed.count === 1;
  });
  if (released && actor) {
    await recordAudit({
      actor,
      action: "EVENT",
      area: "SPOOL",
      description: status === "CANCELLED" ? `Verschieben aus „${transfer.inventoryName}“ abgebrochen` : `Verschieben aus „${transfer.inventoryName}“ abgelehnt`
    });
  }
  return released;
}

// Die Gegenseite hat alles: die Spulen bleiben als "abgegeben" zurueck (Verbrauch und Drucke bleiben in der Statistik),
// mitgegebene Drucker werden ausgeblendet und getrennt. Mehrfaches Abschliessen aendert nichts.
export async function finalizeTransfer(transfer: Transfer, actor: AuditActor | null): Promise<boolean> {
  const { printerIds } = optionsOf(transfer);
  const now = new Date();
  const finalized = await prisma.$transaction(async (tx) => {
    const closed = await tx.transfer.updateMany({
      where: { id: transfer.id, direction: "OUT", status: "PENDING" },
      data: { status: "COMPLETED", completedAt: now }
    });
    if (closed.count !== 1) {
      return false;
    }
    const ids = spoolIdsOf(transfer);
    await tx.spool.updateMany({ where: { id: { in: ids }, transferId: transfer.id, archivedAt: null }, data: { archivedAt: now } });
    await tx.spool.updateMany({
      where: { id: { in: ids }, transferId: transfer.id },
      data: { archiveReason: "TRANSFERRED", transferId: null, lastModifiedAt: now }
    });
    await tx.printerShare.deleteMany({ where: { printerId: { in: printerIds } } });
    await tx.amsSlotAssignment.deleteMany({ where: { printerId: { in: printerIds } } });
    await tx.printer.updateMany({ where: { id: { in: printerIds } }, data: { transferredAt: now, accessCode: null, cameraAccessCode: null } });
    return true;
  });
  if (!finalized) {
    return false;
  }
  for (const printerId of printerIds) {
    disconnectPrinter(printerId);
  }
  if (actor) {
    await recordAudit({
      actor,
      action: "EVENT",
      area: "SPOOL",
      description: `${transfer.spoolCount} Spulen aus „${transfer.inventoryName}“ an eine andere Installation abgegeben`
    });
  }
  return true;
}
