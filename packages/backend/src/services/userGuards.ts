import type { Prisma, User } from "@prisma/client";
import { SUPER_ADMIN_ONLY_USER_FIELDS } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";

// Freigaben und Super-Admin-Status setzt nur ein Super-Admin - ein normaler Admin koennte sich sonst selbst alles freigeben.
export function assertMaySetAccess(actor: User, input: Partial<Record<(typeof SUPER_ADMIN_ONLY_USER_FIELDS)[number], unknown>>): void {
  if (!actor.isSuperAdmin && SUPER_ADMIN_ONLY_USER_FIELDS.some((field) => input[field] !== undefined)) {
    throw new AppError("FORBIDDEN", "Freigaben und Super-Admin-Status kann nur ein Super-Admin ändern.");
  }
}

// Ein Super-Admin-Konto (aendern, loeschen, Passwort zuruecksetzen) darf nur ein Super-Admin anfassen - sonst liesse es sich
// ueber "Passwort zuruecksetzen" uebernehmen.
export function assertMayManage(actor: User, target: User): void {
  if (target.isSuperAdmin && !actor.isSuperAdmin) {
    throw new AppError("FORBIDDEN", "Ein Super-Admin-Konto kann nur ein Super-Admin verwalten.");
  }
}

// Es muss immer mindestens ein Super-Admin bleiben; in der Transaktion, in der es entfernt wird, aufgerufen.
export async function assertAnotherSuperAdminExists(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const others = await tx.user.count({ where: { isSuperAdmin: true, NOT: { id: userId } } });
  if (others === 0) {
    throw new AppError("CONFLICT", "Es muss mindestens ein Super-Admin bestehen bleiben.");
  }
}

// Fuehrt eine Aktion aus, die einen Super-Admin entfernt oder herabstuft, atomar mit der Pruefung "es bleibt einer" -
// Serializable, damit zwei Super-Admins sich nicht gleichzeitig gegenseitig entfernen.
export async function removingSuperAdmin<T>(userId: string, action: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await assertAnotherSuperAdminExists(tx, userId);
      return action(tx);
    },
    { isolationLevel: "Serializable" }
  );
}

export async function findUserOrThrow(id: string) {
  const user = await prisma.user.findUnique({ where: { id } });
  // Gastkonten gehoeren zu ihrer Verbindung und werden nur dort verwaltet
  if (!user || user.isGuest) {
    throw new AppError("NOT_FOUND", "Benutzer wurde nicht gefunden.");
  }
  return user;
}

// Ein Admin darf nur entfernt/herabgestuft werden, wenn danach noch ein anderer Admin existiert -
// sonst koennte sich die Instanz selbst aussperren.
export async function assertAnotherAdminExists(userId: string): Promise<void> {
  const others = await prisma.user.count({ where: { role: "ADMIN", NOT: { id: userId } } });
  if (others === 0) {
    throw new AppError("CONFLICT", "Es muss mindestens ein Admin bestehen bleiben.");
  }
}
