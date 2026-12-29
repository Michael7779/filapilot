import { Router, type Request } from "express";
import type { PeerConnection } from "@prisma/client";
import { z } from "zod";
import { sendSizzleWishesInputSchema, sendWishesInputSchema, sendWishesPreviewInputSchema, takeoverInputSchema, userAccess } from "@filapilot/shared";
import { AppError, sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest } from "../services/auditService.js";
import { previewSendWishes, sendSizzleWishes, sendWishes, takeoverFromHost } from "../services/groupOrderService.js";
import { findUsableConnection } from "../services/peerProxy.js";

// Die Sammelbestellung bei einer verbundenen Installation: eigene Wuensche hinschicken, eigene Artikel abholen.
export const groupOrderRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const idSchema = z.string().uuid();

async function connectionFor(req: Request, area: "filament" | "sizzle"): Promise<PeerConnection> {
  const user = getAuthenticatedUser(req);
  if (!userAccess(user)[area]) {
    throw new AppError("FORBIDDEN", "Dieser Bereich ist für dieses Konto nicht freigegeben.");
  }
  return findUsableConnection(idSchema.parse(req.params.connectionId), user.id);
}

// Threat-Model: Ein Konto koennte fremde Wuensche verschicken (und damit loeschen), Spulen in fremde Lager anlegen oder eine
// Verbindung benutzen, fuer die es nicht freigeschaltet ist. Erzwungen: Anmeldung und Bereichs-Freigabe, Verbindung nur fuer
// eingetragene Konten (404), nur eigene Wuensche (Admins alle), Ziel-Lager braucht EDITOR (404/403), Angaben zu Spulen kommen vom
// Gastgeber und werden mit Zod geprueft. Negativ-Tests: tests/security/groupOrder.test.ts.
// SCOPE: self
groupOrderRouter.post(
  "/:connectionId/wishes/preview",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const connection = await connectionFor(req, "filament");
    const { itemIds } = sendWishesPreviewInputSchema.parse(req.body);
    sendData(res, await previewSendWishes(connection, getAuthenticatedUser(req), itemIds));
  })
);

// SCOPE: self
groupOrderRouter.post(
  "/:connectionId/wishes",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const connection = await connectionFor(req, "filament");
    const input = sendWishesInputSchema.parse(req.body);
    sendData(res, await sendWishes(connection, getAuthenticatedUser(req), input, actorFromRequest(req)));
  })
);

// SCOPE: self
groupOrderRouter.post(
  "/:connectionId/sizzle",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const connection = await connectionFor(req, "sizzle");
    const { wishIds } = sendSizzleWishesInputSchema.parse(req.body);
    sendData(res, await sendSizzleWishes(connection, getAuthenticatedUser(req), wishIds, actorFromRequest(req)));
  })
);

// SCOPE: user
groupOrderRouter.post(
  "/:connectionId/takeover",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const connection = await connectionFor(req, "filament");
    const input = takeoverInputSchema.parse(req.body);
    sendData(res, await takeoverFromHost(connection, getAuthenticatedUser(req), input, actorFromRequest(req)));
  })
);
