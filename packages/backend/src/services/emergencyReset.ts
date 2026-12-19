import { prisma } from "../prisma.js";
import { generateRandomPassword, hashPassword, revokeAllSessionsForUser } from "./authService.js";

// Notfall, wenn sich niemand mehr anmelden kann (kein Mailserver eingerichtet, Passwort vergessen). Nur ueber die Konsole des
// Servers aufrufbar (scripts/resetPassword.ts), nie ueber die API. Ohne Namen trifft es den Super-Admin, wenn es genau einen gibt.
export async function emergencyPasswordReset(username?: string): Promise<{ username: string; password: string }> {
  const candidates = await prisma.user.findMany({
    where: username ? { username } : { isSuperAdmin: true },
    select: { id: true, username: true }
  });
  const [user, ...others] = candidates;
  if (!user) {
    throw new Error(username ? `Benutzer "${username}" wurde nicht gefunden.` : "Es gibt keinen Super-Admin - bitte den Benutzernamen angeben.");
  }
  if (others.length > 0) {
    const names = candidates.map((entry) => entry.username).join(", ");
    throw new Error(`Es gibt mehrere Super-Admins (${names}) - bitte den Benutzernamen angeben.`);
  }
  const password = generateRandomPassword();
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password), mustChangePassword: true, resetToken: null, resetTokenExpiresAt: null }
  });
  await revokeAllSessionsForUser(user.id);
  return { username: user.username, password };
}
