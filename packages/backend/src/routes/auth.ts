import { Router } from "express";
import {
  loginInputSchema,
  changePasswordInputSchema,
  requestPasswordResetInputSchema,
  resetPasswordInputSchema
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";
import { sendData } from "../lib/apiResult.js";
import {
  hashPassword,
  revokeAllSessionsForUser,
  revokeOtherSessionsForUser,
  revokeSession,
  verifyPassword
} from "../services/authService.js";
import { requireAuth, getAuthenticatedUser, SESSION_COOKIE_NAME } from "../middleware/auth.js";
import { startSession } from "../lib/sessionCookie.js";
import { loginRateLimiter } from "../middleware/loginRateLimit.js";
import { createPasswordResetToken, consumePasswordResetToken } from "../services/passwordResetService.js";
import { sendPasswordResetEmail } from "../services/mailService.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";

export const authRouter = Router();

// Threat-Model: Anonyme Requests versuchen sich mit erratenen/gestohlenen Zugangsdaten anzumelden.
// Serverseitig erzwungen: Passwort-Hash-Vergleich (bcrypt), generische Fehlermeldung (kein
// User-Enumeration-Leak). Negativ-Test: falsches Passwort -> 401, unbekannter User -> 401 (gleiche Meldung).
// SCOPE: global
authRouter.post("/login", loginRateLimiter, async (req, res, next) => {
  try {
    const input = loginInputSchema.parse(req.body);
    const user = await prisma.user.findFirst({
      where: { username: { equals: input.username, mode: "insensitive" } }
    });
    const passwordOk = user ? await verifyPassword(input.password, user.passwordHash) : false;

    // Gastkonten verbundener Installationen koennen sich nie anmelden (sie haben auch keinen gueltigen Passwort-Hash).
    if (!user || user.isGuest || !passwordOk) {
      throw new AppError("UNAUTHORIZED", "Benutzername oder Passwort ist falsch.");
    }

    await startSession(res, user.id);
    await recordAudit({
      actor: { id: user.id, username: user.username },
      action: "EVENT",
      area: "USER",
      entityId: user.id,
      description: `Angemeldet: ${user.username}`
    });
    sendData(res, {
      id: user.id,
      username: user.username,
      role: user.role,
      mustChangePassword: user.mustChangePassword
    });
  } catch (err) {
    next(err);
  }
});

// SCOPE: self
authRouter.post("/logout", requireAuth, async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string;
    await revokeSession(rawToken);
    await recordAudit({
      actor: actorFromRequest(req),
      action: "EVENT",
      area: "USER",
      entityId: req.user?.id ?? null,
      description: `Abgemeldet: ${req.user?.username ?? ""}`
    });
    res.clearCookie(SESSION_COOKIE_NAME);
    sendData(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

// Threat-Model: Ein eingeloggter Nutzer koennte versuchen, das Passwort eines anderen zu aendern.
// Serverseitig erzwungen: currentPassword-Pruefung gegen req.user (nicht gegen Body-userId). Danach gelten alle ANDEREN
// Sitzungen und offene Reset-Links nicht mehr (wer sich eingeschlichen hat, fliegt raus).
// Negativ-Tests: falsches currentPassword -> 401, alte Zweit-Sitzung -> 401 (tests/security/sessionRevocation.test.ts).
// SCOPE: self
authRouter.post("/change-password", requireAuth, async (req, res, next) => {
  try {
    const input = changePasswordInputSchema.parse(req.body);
    const user = getAuthenticatedUser(req);
    const currentOk = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!currentOk) {
      throw new AppError("UNAUTHORIZED", "Aktuelles Passwort ist falsch.");
    }
    const newHash = await hashPassword(input.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash, mustChangePassword: false, resetToken: null, resetTokenExpiresAt: null }
    });
    await revokeOtherSessionsForUser(user.id, String(req.cookies?.[SESSION_COOKIE_NAME]));
    await recordAudit({
      actor: { id: user.id, username: user.username },
      action: "EVENT",
      area: "USER",
      entityId: user.id,
      description: `${user.username}: Passwort geändert`
    });
    sendData(res, { changed: true });
  } catch (err) {
    next(err);
  }
});

// Gibt absichtlich immer Erfolg zurueck, unabhaengig davon ob die E-Mail existiert
// (kein User-Enumeration-Leak).
// SCOPE: global
authRouter.post("/request-password-reset", async (req, res, next) => {
  try {
    const input = requestPasswordResetInputSchema.parse(req.body);
    const user = await prisma.user.findFirst({
      where: { email: { equals: input.email, mode: "insensitive" } }
    });
    if (user && !user.isGuest) {
      const rawToken = await createPasswordResetToken(user.id);
      await sendPasswordResetEmail(user.email, rawToken);
    }
    sendData(res, { requested: true });
  } catch (err) {
    next(err);
  }
});

// SCOPE: global (Token IST die Autorisierung, kein Login noetig)
authRouter.post("/reset-password", async (req, res, next) => {
  try {
    const input = resetPasswordInputSchema.parse(req.body);
    const userId = await consumePasswordResetToken(input.token);
    if (!userId) {
      throw new AppError("UNAUTHORIZED", "Der Link ist ungültig oder abgelaufen.");
    }
    const newHash = await hashPassword(input.newPassword);
    const resetUser = await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash, mustChangePassword: false }
    });
    await revokeAllSessionsForUser(userId);
    await recordAudit({
      actor: { id: resetUser.id, username: resetUser.username },
      action: "EVENT",
      area: "USER",
      entityId: resetUser.id,
      description: `${resetUser.username}: Passwort per E-Mail-Link zurückgesetzt`
    });
    sendData(res, { reset: true });
  } catch (err) {
    next(err);
  }
});
