import type { Request } from "express";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { getAuthenticatedUser } from "../middleware/auth.js";

// Regeln fuer Gaeste in der Sammelbestellung (docs/design/instanzen-verbinden.md): eigene Wuensche ja, fremde nur mit der Freigabe
// "mitverwalten". Hat die Person hier auch ein eigenes Konto, zaehlen ihre Wuensche unter diesem.

export function wisherIdOf(req: Request): string {
  return req.peer?.accountUserId ?? getAuthenticatedUser(req).id;
}

export async function wisherOf(req: Request): Promise<{ id: string; username: string }> {
  const id = wisherIdOf(req);
  const user = getAuthenticatedUser(req);
  if (id === user.id) {
    return user;
  }
  return prisma.user.findUniqueOrThrow({ where: { id }, select: { id: true, username: true } });
}

function manages(req: Request): boolean {
  return !req.peer || req.peer.filamentOrderManage;
}

// Aktionen an der gemeinsamen Bestellung (Versand, Aufraeumen)
export function assertMayManageOrder(req: Request): void {
  if (!manages(req)) {
    throw new AppError("FORBIDDEN", "Das verwaltet der Gastgeber der Sammelbestellung.");
  }
}

// Status, Auswahl, Preis und Lieferform: eigene Konten bei allen Wuenschen, Gaeste nur bei eigenen.
export async function assertGuestMayChange(req: Request, itemIds: string[]): Promise<void> {
  if (manages(req)) {
    return;
  }
  const foreign = await prisma.wishlistItem.count({ where: { id: { in: itemIds }, NOT: { addedByUserId: wisherIdOf(req) } } });
  const nobody = await prisma.wishlistItem.count({ where: { id: { in: itemIds }, addedByUserId: null } });
  if (foreign + nobody > 0) {
    throw new AppError("FORBIDDEN", "Fremde Wünsche verwaltet der Gastgeber der Sammelbestellung.");
  }
}

// Ein Gast traegt nur fuer sich ein - sonst koennte er anderen Kosten zuschreiben.
export function assertGuestKeepsWisher(req: Request, addedByUserId: string | undefined): void {
  if (req.peer && addedByUserId !== undefined && addedByUserId !== wisherIdOf(req)) {
    throw new AppError("FORBIDDEN", "Über eine Verbindung kannst du nur für dich selbst eintragen.");
  }
}
