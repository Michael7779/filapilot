import type { NextFunction, Request, Response } from "express";
import type { User, UserRole } from "@prisma/client";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { findUserBySessionToken } from "../services/authService.js";

const SESSION_COOKIE_NAME = "fp_session";
// "Zuletzt aktiv" wird hoechstens einmal pro Minute geschrieben - nicht bei jedem Request.
const ACTIVITY_UPDATE_INTERVAL_MS = 60_000;

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  // Schon angemeldet (z.B. durch requireFilamentAccess vor dem Router): nicht noch einmal in der Datenbank nachschlagen.
  if (req.user) {
    next();
    return;
  }
  try {
    const rawToken: unknown = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== "string" || rawToken.length === 0) {
      next(new AppError("UNAUTHORIZED", "Anmeldung erforderlich."));
      return;
    }

    const user = await findUserBySessionToken(rawToken);
    if (!user || user.isGuest) {
      next(new AppError("UNAUTHORIZED", "Sitzung ungültig oder abgelaufen."));
      return;
    }

    const now = new Date();
    if (!user.lastActiveAt || now.getTime() - user.lastActiveAt.getTime() > ACTIVITY_UPDATE_INTERVAL_MS) {
      await prisma.user.update({ where: { id: user.id }, data: { lastActiveAt: now } });
      user.lastActiveAt = now;
    }

    req.user = user;
    next();
  } catch (err) {
    // Async-Middleware: ohne das wuerde ein Datenbankfehler den Prozess beenden.
    next(err);
  }
}

// Nach requireAuth einsetzen auf jeder Route AUSSER /api/auth/change-password und
// /api/auth/logout - ein Nutzer mit mustChangePassword darf sonst nichts erreichen.
export function requirePasswordAlreadyChanged(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (req.user?.mustChangePassword) {
    next(new AppError("FORBIDDEN", "Passwort muss zuerst geändert werden."));
    return;
  }
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      next(new AppError("FORBIDDEN", "Dafür fehlt die Berechtigung."));
      return;
    }
    next();
  };
}

// Fuer alles, womit sich ein gewoehnlicher Admin selbst hochstufen koennte (Mailserver, Sicherungen herunterladen/einspielen).
export function assertSuperAdmin(req: Request): void {
  if (!req.user?.isSuperAdmin) {
    throw new AppError("FORBIDDEN", "Dafür sind Super-Admin-Rechte nötig.");
  }
}

export function requireSuperAdmin(req: Request, _res: Response, next: NextFunction): void {
  assertSuperAdmin(req);
  next();
}

// Liest req.user typsicher ohne "!" - wirft, falls requireAuth aus Versehen fehlt
// (Programmierfehler, nicht der normale 401-Pfad eines echten Requests).
export function getAuthenticatedUser(req: Request): User {
  if (!req.user) {
    throw new Error("getAuthenticatedUser() ohne vorherige requireAuth-Middleware aufgerufen.");
  }
  return req.user;
}

export { SESSION_COOKIE_NAME };
