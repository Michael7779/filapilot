import type { WishlistPerson } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";

// Nur Konten mit Zugriff auf die Filamentverwaltung (wie userAccess): nur sie sehen die Wunschliste ueberhaupt
// Gaeste verbundener Installationen tragen ihre Wuensche selbst ein und stehen nicht zur Auswahl.
const HAS_FILAMENT_ACCESS = { isGuest: false, OR: [{ isSuperAdmin: true }, { canUseFilament: true }] };

// Die Personen, fuer die ein Wunsch eingetragen werden kann - bewusst nur id und Benutzername
export async function listWishlistPeople(): Promise<WishlistPerson[]> {
  return prisma.user.findMany({ where: HAS_FILAMENT_ACCESS, select: { id: true, username: true }, orderBy: { username: "asc" }, take: 200 });
}

export async function findWisherOrThrow(userId: string): Promise<WishlistPerson> {
  const person = await prisma.user.findFirst({ where: { AND: [{ id: userId }, HAS_FILAMENT_ACCESS] }, select: { id: true, username: true } });
  if (!person) {
    throw new AppError("VALIDATION_ERROR", "Diese Person gibt es nicht oder sie hat keinen Zugriff auf die Wunschliste.");
  }
  return person;
}
