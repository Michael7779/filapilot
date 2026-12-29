import { prisma } from "../prisma.js";
import { AppError } from "./apiResult.js";

// Lager des Druckers und die mitnutzenden Lager - alles, was eine Antwort und die Rechte-Pruefung brauchen.
export const PRINTER_INCLUDE = { inventory: true, shares: { select: { inventoryId: true } } } as const;

// Drucker samt Lagern oder 404 - Grundlage aller Drucker-Routen.
export async function findPrinterOrThrow(id: string) {
  const printer = await prisma.printer.findFirst({ where: { id, transferredAt: null }, include: PRINTER_INCLUDE });
  if (!printer) {
    throw new AppError("NOT_FOUND", "Drucker wurde nicht gefunden.");
  }
  return printer;
}
