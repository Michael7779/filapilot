import { Router } from "express";
import { isRecordNotFound } from "../lib/prismaErrors.js";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { getAuthenticatedUser } from "../middleware/auth.js";
import { toPublicSpool } from "../lib/mappers.js";
import { describeSpool, spoolSnapshot } from "../lib/auditSnapshots.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import { deletePhoto } from "../services/spoolPhotoService.js";
import { requireAccessToObjectInventory } from "../services/inventoryAccess.js";
import { requireActiveUser, idParamSchema, SPOOL_INCLUDE, inventoryOf, findSpoolOrThrow } from "./spoolShared.js";
import { assertNotInTransfer } from "../services/transferLock.js";

export const spoolLifecycleRouter = Router();

// Archivieren: die Spule verschwindet aus dem Bestand, ihr Verbrauch bleibt in der Statistik.
// SCOPE: user
spoolLifecycleRouter.post(
  "/:id/archive",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const spool = await findSpoolOrThrow(idParamSchema.parse(req.params.id));
    await requireAccessToObjectInventory(getAuthenticatedUser(req), spool.inventoryId, "EDITOR");
    assertNotInTransfer(spool);
    const updated = spool.archivedAt
      ? spool
      : await prisma.spool.update({
          where: { id: spool.id },
          data: { archivedAt: new Date(), archiveReason: "MANUAL", lastModifiedAt: new Date() },
          include: SPOOL_INCLUDE
        });
    if (!spool.archivedAt) {
      await recordAudit({
        actor: actorFromRequest(req),
        action: "EVENT",
        area: "SPOOL",
        entityId: spool.id,
        inventory: inventoryOf(updated),
        description: `${describeSpool(updated)}: archiviert`
      });
    }
    sendData(res, toPublicSpool(updated));
  })
);

// SCOPE: user
spoolLifecycleRouter.post(
  "/:id/unarchive",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const spool = await findSpoolOrThrow(idParamSchema.parse(req.params.id));
    await requireAccessToObjectInventory(getAuthenticatedUser(req), spool.inventoryId, "EDITOR");
    assertNotInTransfer(spool);
    const updated = spool.archivedAt
      ? await prisma.spool.update({
          where: { id: spool.id },
          data: { archivedAt: null, archiveReason: null, lastModifiedAt: new Date() },
          include: SPOOL_INCLUDE
        })
      : spool;
    if (spool.archivedAt) {
      await recordAudit({
        actor: actorFromRequest(req),
        action: "EVENT",
        area: "SPOOL",
        entityId: spool.id,
        inventory: inventoryOf(updated),
        description: `${describeSpool(updated)}: wiederhergestellt`
      });
    }
    sendData(res, toPublicSpool(updated));
  })
);

// Manuelles Umschalten auf "geoeffnet" (z.B. wenn die automatische Erkennung - Gewichtsaenderung/AMS-Zuordnung -
// noch nicht gegriffen hat, die Spule aber schon angebrochen ist). Kein Weg zurueck auf "ungeoeffnet" - das waere
// nur ueber ein Bearbeiten der Rohdaten sinnvoll, nicht als eigene Aktion.
// SCOPE: user
spoolLifecycleRouter.post(
  "/:id/mark-opened",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const spool = await findSpoolOrThrow(idParamSchema.parse(req.params.id));
    await requireAccessToObjectInventory(getAuthenticatedUser(req), spool.inventoryId, "EDITOR");
    assertNotInTransfer(spool);
    const updated = spool.openedAt
      ? spool
      : await prisma.spool.update({
          where: { id: spool.id },
          data: { openedAt: new Date(), lastModifiedAt: new Date() },
          include: SPOOL_INCLUDE
        });
    if (!spool.openedAt) {
      await recordAudit({
        actor: actorFromRequest(req),
        action: "EVENT",
        area: "SPOOL",
        entityId: spool.id,
        inventory: inventoryOf(updated),
        description: `${describeSpool(updated)}: als geöffnet markiert`
      });
    }
    sendData(res, toPublicSpool(updated));
  })
);

// SCOPE: user
spoolLifecycleRouter.delete(
  "/:id",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const before = await findSpoolOrThrow(id);
    await requireAccessToObjectInventory(getAuthenticatedUser(req), before.inventoryId, "EDITOR");
    // Ein abgegebener Eintrag darf geloescht werden, eine Spule mitten im Verschieben nicht
    assertNotInTransfer({ transferId: before.transferId, archiveReason: null });
    await prisma.spool.delete({ where: { id } }).catch((err: unknown) => {
      if (isRecordNotFound(err)) {
        throw new AppError("NOT_FOUND", "Spule wurde nicht gefunden.");
      }
      throw err;
    });
    await deletePhoto(id);
    await recordAudit({
      actor: actorFromRequest(req),
      action: "DELETE",
      area: "SPOOL",
      entityId: id,
      inventory: inventoryOf(before),
      description: describeSpool(before),
      before: spoolSnapshot(before)
    });
    sendData(res, { deleted: true });
  })
);
