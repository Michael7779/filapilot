import type { Prisma, User } from "@prisma/client";
import type { InventoryRole } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";
import { findInventoryRole, roleAtLeast } from "./inventoryAccess.js";

// Ein Drucker gehoert zu genau einem Lager (Printer.inventoryId) und kann mit weiteren geteilt sein (PrinterShare). Spulen aller
// dieser Lager duerfen in seinem AMS liegen; Verbindung, Kamera-Einrichtung, Teilen und Loeschen bleiben beim Lager des Druckers.

export interface SharedPrinter {
  inventoryId: string;
  shares: { inventoryId: string }[];
}

export function inventoriesOfPrinter(printer: SharedPrinter): string[] {
  return [printer.inventoryId, ...printer.shares.map((share) => share.inventoryId)];
}

// Alle Drucker, die eines der Lager benutzt (eigene und geteilte).
export function printersOfInventories(inventoryIds: string[]): Prisma.PrinterWhereInput {
  return { transferredAt: null, OR: [{ inventoryId: { in: inventoryIds } }, { shares: { some: { inventoryId: { in: inventoryIds } } } }] };
}

// Die Lager eines Druckers aus der Datenbank (leer, wenn es ihn nicht gibt).
export async function loadPrinterInventoryIds(printerId: string): Promise<string[]> {
  const printer = await prisma.printer.findUnique({ where: { id: printerId }, select: { inventoryId: true, shares: { select: { inventoryId: true } } } });
  return printer ? inventoriesOfPrinter(printer) : [];
}

// Die anderen Lager, mit denen sich dieses Lager mindestens einen Drucker teilt.
export async function linkedInventoryIds(db: Pick<Prisma.TransactionClient, "printer">, inventoryId: string): Promise<string[]> {
  const printers = await db.printer.findMany({
    where: printersOfInventories([inventoryId]),
    select: { inventoryId: true, shares: { select: { inventoryId: true } } }
  });
  return [...new Set(printers.flatMap((printer) => inventoriesOfPrinter(printer)))].filter((id) => id !== inventoryId);
}

// Fuer Drucker-Aktionen, die jedes mitnutzende Lager darf (ansehen, Faecher, Licht): es zaehlt die hoechste Rolle in einem
// dieser Lager. Ohne Zugriff auf eines davon 404, mit zu kleiner Rolle 403.
export async function requirePrinterRole(user: Pick<User, "id" | "role">, printer: SharedPrinter, minimum: InventoryRole): Promise<void> {
  const roles = await Promise.all(inventoriesOfPrinter(printer).map((id) => findInventoryRole(user, id)));
  if (roles.every((role) => role === null)) {
    throw new AppError("NOT_FOUND", "Drucker wurde nicht gefunden.");
  }
  if (!roles.some((role) => role !== null && roleAtLeast(role, minimum))) {
    throw new AppError("FORBIDDEN", "Dafür fehlt die Berechtigung in diesem Lager.");
  }
}
