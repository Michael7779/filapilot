import { prisma } from "../prisma.js";
import { AppError } from "./apiResult.js";

// Drucker samt Lager oder 404 - Grundlage aller Drucker-Routen.
export async function findPrinterOrThrow(id: string) {
  const printer = await prisma.printer.findUnique({ where: { id }, include: { inventory: true } });
  if (!printer) {
    throw new AppError("NOT_FOUND", "Drucker wurde nicht gefunden.");
  }
  return printer;
}
