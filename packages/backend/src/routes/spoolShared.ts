import { z } from "zod";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";
import { requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";

export const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;

export const idParamSchema = z.string().uuid();

export const SPOOL_INCLUDE = { material: true, manufacturer: true, inventory: true } as const;

export function inventoryOf(spool: { inventory: { id: string; name: string } | null }): { id: string; name: string } | null {
  return spool.inventory ? { id: spool.inventory.id, name: spool.inventory.name } : null;
}

export async function findSpoolOrThrow(id: string) {
  const spool = await prisma.spool.findUnique({ where: { id }, include: SPOOL_INCLUDE });
  if (!spool) {
    throw new AppError("NOT_FOUND", "Spule wurde nicht gefunden.");
  }
  return spool;
}
