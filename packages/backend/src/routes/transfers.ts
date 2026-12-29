import express, { Router } from "express";
import { z } from "zod";
import { acceptTransferInputSchema, createTransferInputSchema, importTransferInputSchema, transferBundleSchema } from "@filapilot/shared";
import { AppError, sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged, requireRole } from "../middleware/auth.js";
import { actorFromRequest } from "../services/auditService.js";
import { prisma } from "../prisma.js";
import { buildBundle } from "../services/transferExport.js";
import { importBundle, previewImport } from "../services/transferImport.js";
import { acceptOffer, cancelOutgoing, installationName, listOffers, previewOffer, pushBundle, rejectOffer, syncOutgoing } from "../services/transferPeer.js";
import { createTransfer, finalizeTransfer, findTransferOrThrow, listTransfers, releaseTransfer, toTransferView } from "../services/transferService.js";

// Spulen und Lager in eine andere Installation verschieben (beide Seiten).
export const transfersRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const requireAdmin = [requireAuth, requirePasswordAlreadyChanged, requireRole("ADMIN")] as const;
const idSchema = z.string().uuid();
// Pakete mit Verlauf sind groesser als gewoehnliche Anfragen; gelesen wird erst nach der Anmeldung
const bundleBody = express.json({ limit: "25mb" });

// Threat-Model: Ein Konto koennte Spulen aus Lagern abziehen oder in Lager schreiben, fuer die es keine Rechte hat, oder fremde
// Uebergaben abschliessen (dann gelten Spulen als abgegeben). Erzwungen: einzelne Spulen brauchen Bearbeiten, ganze Lager und
// Drucker Besitzer; ueber eine Verbindung nur Admins; Uebergaben anderer sind unsichtbar (404); Angebote und Eingaenge nur Admins.
// Negativ-Tests: tests/security/transfers.test.ts.
// SCOPE: self
transfersRouter.get(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    sendData(res, await listTransfers(getAuthenticatedUser(req)));
  })
);

// SCOPE: user
transfersRouter.post(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = createTransferInputSchema.parse(req.body);
    const transfer = await createTransfer(getAuthenticatedUser(req), input, actorFromRequest(req));
    const connection = transfer.connectionId ? await prisma.peerConnection.findUnique({ where: { id: transfer.connectionId } }) : null;
    if (connection?.direction === "CLIENT") {
      try {
        await pushBundle(connection, transfer);
      } catch (err) {
        await releaseTransfer(transfer, "CANCELLED", null);
        throw err;
      }
    }
    sendData(res, toTransferView(transfer), 201);
  })
);

// Das Paket zum Herunterladen (Weg per Datei). Die Fotos fuegt der Browser hinzu.
// SCOPE: self
transfersRouter.get(
  "/:id/bundle",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const transfer = await findTransferOrThrow(getAuthenticatedUser(req), idSchema.parse(req.params.id), "OUT");
    if (transfer.status !== "PENDING" || transfer.connectionId) {
      throw new AppError("CONFLICT", "Zu dieser Übergabe gibt es keine Datei.");
    }
    sendData(res, await buildBundle(transfer, await installationName()));
  })
);

// Weg per Datei: der Absender bestaetigt, dass die Spulen drueben angekommen sind.
// SCOPE: self
transfersRouter.post(
  "/:id/complete",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const transfer = await findTransferOrThrow(getAuthenticatedUser(req), idSchema.parse(req.params.id), "OUT");
    if (transfer.connectionId) {
      throw new AppError("CONFLICT", "Über eine Verbindung bestätigt die andere Seite.");
    }
    if (!(await finalizeTransfer(transfer, actorFromRequest(req)))) {
      throw new AppError("CONFLICT", "Diese Übergabe ist nicht mehr offen.");
    }
    sendData(res, { completed: true });
  })
);

// SCOPE: self
transfersRouter.post(
  "/:id/cancel",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const transfer = await findTransferOrThrow(getAuthenticatedUser(req), idSchema.parse(req.params.id), "OUT");
    if (transfer.status !== "PENDING") {
      throw new AppError("CONFLICT", "Diese Übergabe ist nicht mehr offen.");
    }
    await cancelOutgoing(transfer, actorFromRequest(req));
    sendData(res, { cancelled: true });
  })
);

// SCOPE: self
transfersRouter.post(
  "/:id/sync",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const user = getAuthenticatedUser(req);
    const id = idSchema.parse(req.params.id);
    await syncOutgoing(await findTransferOrThrow(user, id, "OUT"), actorFromRequest(req));
    sendData(res, toTransferView(await findTransferOrThrow(user, id, "OUT")));
  })
);

// SCOPE: user
transfersRouter.post(
  "/preview",
  ...requireActiveUser,
  bundleBody,
  asyncHandler(async (req, res) => {
    const { bundle } = z.object({ bundle: transferBundleSchema }).strict().parse(req.body);
    sendData(res, await previewImport(getAuthenticatedUser(req), bundle));
  })
);

// SCOPE: user
transfersRouter.post(
  "/import",
  ...requireActiveUser,
  bundleBody,
  asyncHandler(async (req, res) => {
    const { bundle, ...input } = importTransferInputSchema.parse(req.body);
    const own = await prisma.transfer.findUnique({ where: { id_direction: { id: bundle.transferId, direction: "OUT" } }, select: { id: true } });
    if (own) {
      throw new AppError("CONFLICT", "Diese Datei stammt aus dieser Installation. Brich das Verschieben dort ab, statt sie einzuspielen.");
    }
    sendData(res, await importBundle(getAuthenticatedUser(req), bundle, input, { connectionId: null, peerName: null }, actorFromRequest(req)));
  })
);

async function incomingBundle(id: string) {
  const transfer = await prisma.transfer.findUnique({ where: { id_direction: { id, direction: "IN" } } });
  if (!transfer || transfer.status !== "PENDING" || !transfer.connectionId) {
    throw new AppError("NOT_FOUND", "Übergabe wurde nicht gefunden.");
  }
  return { transfer, connectionId: transfer.connectionId, bundle: transferBundleSchema.parse(transfer.payload) };
}

// SCOPE: global
transfersRouter.get(
  "/incoming/:id/preview",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const { bundle } = await incomingBundle(idSchema.parse(req.params.id));
    sendData(res, await previewImport(getAuthenticatedUser(req), bundle));
  })
);

// SCOPE: global
transfersRouter.post(
  "/incoming/:id/accept",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const input = acceptTransferInputSchema.parse(req.body);
    const { transfer, connectionId, bundle } = await incomingBundle(idSchema.parse(req.params.id));
    sendData(res, await importBundle(getAuthenticatedUser(req), bundle, input, { connectionId, peerName: transfer.peerName }, actorFromRequest(req)));
  })
);

// SCOPE: global
transfersRouter.post(
  "/incoming/:id/reject",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const { transfer } = await incomingBundle(idSchema.parse(req.params.id));
    await releaseTransfer(transfer, "REJECTED", actorFromRequest(req));
    sendData(res, { rejected: true });
  })
);

// SCOPE: global
transfersRouter.get(
  "/offers",
  ...requireAdmin,
  asyncHandler(async (_req, res) => {
    sendData(res, await listOffers());
  })
);

// SCOPE: global
transfersRouter.get(
  "/offers/:connectionId/:id/preview",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    sendData(res, await previewOffer(getAuthenticatedUser(req), idSchema.parse(req.params.connectionId), idSchema.parse(req.params.id)));
  })
);

// SCOPE: global
transfersRouter.post(
  "/offers/:connectionId/:id/accept",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const input = acceptTransferInputSchema.parse(req.body);
    const ids = { connectionId: idSchema.parse(req.params.connectionId), id: idSchema.parse(req.params.id) };
    sendData(res, await acceptOffer(getAuthenticatedUser(req), ids.connectionId, ids.id, input, actorFromRequest(req)));
  })
);

// SCOPE: global
transfersRouter.post(
  "/offers/:connectionId/:id/reject",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    await rejectOffer(idSchema.parse(req.params.connectionId), idSchema.parse(req.params.id));
    sendData(res, { rejected: true });
  })
);
