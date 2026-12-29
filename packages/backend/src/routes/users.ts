import { Router } from "express";
import { z } from "zod";
import {
  createUserInputSchema,
  updateOwnPreferencesInputSchema,
  updateOwnThemeInputSchema,
  updateUserInputSchema
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { requireAuth, requirePasswordAlreadyChanged, requireRole, getAuthenticatedUser } from "../middleware/auth.js";
import { generateRandomPassword, hashPassword } from "../services/authService.js";
import { sendNewAccountEmail, sendPasswordResetByAdminEmail } from "../services/mailService.js";
import { omitUndefined } from "../lib/omitUndefined.js";
import { userSnapshot } from "../lib/auditSnapshots.js";
import { actorFromRequest, recordAudit, recordUpdate } from "../services/auditService.js";
import { toPublicUser } from "../lib/mappers.js";
import { assertUserOwnsNoInventoryAlone } from "../services/inventoryService.js";
import { refreshSocketAccess } from "../socket.js";
import { pushPersonsToAll } from "../services/peerConnectionService.js";
import { assertMaySetAccess, assertMayManage, removingSuperAdmin, findUserOrThrow, assertAnotherAdminExists } from "../services/userGuards.js";

export const usersRouter = Router();

// SCOPE: self
usersRouter.get("/me", requireAuth, (req, res) => {
  sendData(res, toPublicUser(getAuthenticatedUser(req)));
});

// Threat-Model: Nutzer A koennte versuchen, die Akzentfarbe von Nutzer B zu setzen, indem er eine
// fremde userId im Body mitschickt. Serverseitig erzwungen: Update immer auf req.user.id, niemals
// auf eine Body-userId. Negativ-Test: Body mit fremder userId wird ignoriert, es aendert sich nur
// das eigene Konto.
// SCOPE: self
usersRouter.patch("/me/theme", requireAuth, requirePasswordAlreadyChanged, async (req, res, next) => {
  try {
    const input = updateOwnThemeInputSchema.parse(req.body);
    const current = getAuthenticatedUser(req);
    const updated = await prisma.user.update({
      where: { id: current.id },
      data: { themeAccentColor: input.themeAccentColor }
    });
    await recordUpdate({
      actor: actorFromRequest(req),
      area: "USER",
      entityId: current.id,
      description: `${current.username}: Akzentfarbe`,
      before: { themeAccentColor: current.themeAccentColor },
      after: { themeAccentColor: updated.themeAccentColor }
    });
    sendData(res, toPublicUser(updated));
  } catch (err) {
    next(err);
  }
});

// notifyWishlistRestock (E-Mail bei Wiederverfuegbarkeit) gilt wie die anderen Felder nur fuer das eigene Konto und muss ein Ja/Nein sein.
// Threat-Model: Nutzer A koennte die Ansicht/Seitengroesse/den gesehenen Verlauf von Nutzer B aendern oder ungueltige
// Werte speichern. Serverseitig erzwungen: Update immer auf req.user.id (nie eine Body-userId), Werte nur aus fester
// Liste bzw. Laenge begrenzt (Zod). Negativ-Tests: anonym 401, fremde userId im Body wird ignoriert, ungueltige
// Ansicht/Seitengroesse 400.
// SCOPE: self
usersRouter.patch(
  "/me/preferences",
  requireAuth,
  requirePasswordAlreadyChanged,
  asyncHandler(async (req, res) => {
    const input = updateOwnPreferencesInputSchema.parse(req.body);
    const current = getAuthenticatedUser(req);
    const updated = await prisma.user.update({
      where: { id: current.id },
      data: omitUndefined({
        spoolView: input.spoolView,
        spoolPageSize: input.spoolPageSize,
        notifyWishlistRestock: input.notifyWishlistRestock,
        lastSeenChangelogVersion: input.lastSeenChangelogVersion
      })
    });
    sendData(res, toPublicUser(updated));
  })
);

// Threat-Model: Ein Nutzer ohne Admin-Rolle koennte versuchen, sich selbst oder andere als Admin
// anzulegen. Serverseitig erzwungen: requireRole("ADMIN") vor dem Handler. Negativ-Test: Nutzer
// mit Rolle USER erhaelt 403.
// SCOPE: global
usersRouter.post(
  "/",
  requireAuth,
  requirePasswordAlreadyChanged,
  requireRole("ADMIN"),
  async (req, res, next) => {
    try {
      const input = createUserInputSchema.parse(req.body);
      assertMaySetAccess(getAuthenticatedUser(req), input);
      if (input.isSuperAdmin && input.role !== "ADMIN") {
        throw new AppError("VALIDATION_ERROR", "Ein Super-Admin muss die Rolle Admin haben.");
      }
      const duplicate = await prisma.user.findFirst({
        where: {
          OR: [
            { username: { equals: input.username, mode: "insensitive" } },
            { email: { equals: input.email, mode: "insensitive" } }
          ]
        },
        select: { id: true }
      });
      if (duplicate) {
        throw new AppError(
          "CONFLICT",
          "Benutzername oder E-Mail-Adresse ist bereits vergeben."
        );
      }
      const temporaryPassword = generateRandomPassword();
      const passwordHash = await hashPassword(temporaryPassword);
      const created = await prisma.user.create({
        data: {
          username: input.username,
          email: input.email,
          role: input.role,
          isSuperAdmin: input.isSuperAdmin ?? false,
          canUseFilament: input.canUseFilament ?? true,
          canUseSizzle: input.canUseSizzle ?? false,
          mustChangePassword: input.forcePasswordChange,
          passwordHash
        }
      });
      await recordAudit({
        actor: actorFromRequest(req),
        action: "CREATE",
        area: "USER",
        entityId: created.id,
        description: created.username,
        after: userSnapshot(created)
      });
      const emailSent = await sendNewAccountEmail(created.email, created.username, temporaryPassword);
      sendData(
        res,
        {
          ...toPublicUser(created),
          ...(emailSent ? {} : { temporaryPassword })
        },
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

// SCOPE: global
usersRouter.get(
  "/",
  requireAuth,
  requirePasswordAlreadyChanged,
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({ where: { isGuest: false }, orderBy: { createdAt: "asc" } });
    sendData(
      res,
      users.map((user) => toPublicUser(user))
    );
  })
);

const idParamSchema = z.string().uuid();

const requireAdmin = [requireAuth, requirePasswordAlreadyChanged, requireRole("ADMIN")] as const;

// Threat-Model: Ein normaler Benutzer koennte versuchen, fremde Konten zu aendern, zu loeschen oder deren
// Passwort zu setzen (Kontouebernahme); ein Admin koennte sich versehentlich aussperren. Serverseitig
// erzwungen: requireRole("ADMIN"); Benutzername/E-Mail bleiben ohne Gross-/Kleinschreibung eindeutig;
// der letzte Admin kann weder geloescht noch herabgestuft werden; das eigene Konto kann nicht geloescht
// werden und das Passwort nicht ueber "zuruecksetzen" (dafuer gibt es "Passwort aendern").
// Negativ-Tests: kein Cookie -> 401, USER -> 403, letzter Admin -> 409, Duplikat -> 409.
// Freigaben/Super-Admin (docs/requirements/sizzle.md, Z2-Z5): setzen nur Super-Admins (403), ein Super-Admin-Konto fasst nur ein
// Super-Admin an (403), der letzte Super-Admin bleibt (409), ein Super-Admin ist immer Admin (400).
// Negativ-Tests: tests/security/userAccess.test.ts.
// SCOPE: global
usersRouter.patch("/:id", ...requireAdmin, asyncHandler(async (req, res) => {
  const id = idParamSchema.parse(req.params.id);
  const input = updateUserInputSchema.parse(req.body);
  const actor = getAuthenticatedUser(req);
  assertMaySetAccess(actor, input);
  const target = await findUserOrThrow(id);
  assertMayManage(actor, target);

  const finalSuperAdmin = input.isSuperAdmin ?? target.isSuperAdmin;
  if (finalSuperAdmin && (input.role ?? target.role) !== "ADMIN") {
    throw new AppError("VALIDATION_ERROR", "Ein Super-Admin muss die Rolle Admin haben.");
  }
  if (input.role === "USER" && target.role === "ADMIN") {
    await assertAnotherAdminExists(id);
  }
  if (input.username !== undefined || input.email !== undefined) {
    const duplicate = await prisma.user.findFirst({
      where: {
        NOT: { id },
        OR: [
          ...(input.username !== undefined
            ? [{ username: { equals: input.username, mode: "insensitive" as const } }]
            : []),
          ...(input.email !== undefined
            ? [{ email: { equals: input.email, mode: "insensitive" as const } }]
            : [])
        ]
      },
      select: { id: true }
    });
    if (duplicate) {
      throw new AppError("CONFLICT", "Benutzername oder E-Mail-Adresse ist bereits vergeben.");
    }
  }
  const data = omitUndefined(input);
  const updated =
    target.isSuperAdmin && !finalSuperAdmin
      ? await removingSuperAdmin(id, (tx) => tx.user.update({ where: { id }, data }))
      : await prisma.user.update({ where: { id }, data });
  await recordUpdate({
    actor: actorFromRequest(req),
    area: "USER",
    entityId: id,
    description: updated.username,
    before: userSnapshot(target),
    after: userSnapshot(updated)
  });
  // Eine entzogene Filament-Freigabe gilt sofort auch fuer den Live-Druckerstatus
  void refreshSocketAccess();
  sendData(res, toPublicUser(updated));
}));

// SCOPE: global
usersRouter.delete(
  "/:id",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    if (id === getAuthenticatedUser(req).id) {
      throw new AppError("CONFLICT", "Das eigene Konto kann nicht gelöscht werden.");
    }
    const target = await findUserOrThrow(id);
    assertMayManage(getAuthenticatedUser(req), target);
    if (target.role === "ADMIN") {
      await assertAnotherAdminExists(id);
    }
    // Mit dem Benutzer verschwinden seine Mitgliedschaften - ein Lager, in dem er der einzige Besitzer ist, bliebe sonst ohne Besitzer.
    await assertUserOwnsNoInventoryAlone(id);
    // Verbindungen, die das Konto benutzt hat: dem jeweiligen Gastgeber danach melden, dass es das Konto nicht mehr gibt
    const usedConnections = (await prisma.peerUser.findMany({ where: { userId: id }, select: { connectionId: true } })).map((use) => use.connectionId);
    if (target.isSuperAdmin) {
      await removingSuperAdmin(id, (tx) => tx.user.delete({ where: { id } }));
    } else {
      await prisma.user.delete({ where: { id } });
    }
    await recordAudit({
      actor: actorFromRequest(req),
      action: "DELETE",
      area: "USER",
      entityId: id,
      description: target.username,
      before: userSnapshot(target)
    });
    void pushPersonsToAll(usedConnections);
    sendData(res, { deleted: true });
  })
);

// SCOPE: global
usersRouter.post("/:id/reset-password", ...requireAdmin, asyncHandler(async (req, res) => {
  const id = idParamSchema.parse(req.params.id);
  if (id === getAuthenticatedUser(req).id) {
    throw new AppError("CONFLICT", "Das eigene Passwort bitte über \"Passwort ändern\" setzen.");
  }
  const target = await findUserOrThrow(id);
  assertMayManage(getAuthenticatedUser(req), target);
  const temporaryPassword = generateRandomPassword();
  await prisma.$transaction([
    prisma.user.update({
      where: { id },
      data: {
        passwordHash: await hashPassword(temporaryPassword),
        mustChangePassword: true,
        resetToken: null,
        resetTokenExpiresAt: null
      }
    }),
    prisma.session.deleteMany({ where: { userId: id } })
  ]);
  await recordAudit({
    actor: actorFromRequest(req),
    action: "EVENT",
    area: "USER",
    entityId: id,
    description: `${target.username}: Passwort zurückgesetzt`
  });
  const emailSent = await sendPasswordResetByAdminEmail(target.email, target.username, temporaryPassword);
  sendData(res, { username: target.username, ...(emailSent ? {} : { temporaryPassword }) });
}));
