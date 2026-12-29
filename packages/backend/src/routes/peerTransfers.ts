import express, { Router, type Request, type RequestHandler } from "express";
import { Prisma, type PeerConnection, type Transfer } from "@prisma/client";
import { transferBundleSchema } from "@filapilot/shared";
import { z } from "zod";
import { AppError, sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { prisma } from "../prisma.js";
import { detectImageType, MAX_PHOTO_BYTES, readPhoto, savePhoto } from "../services/spoolPhotoService.js";
import { buildBundle, spoolIdsOf } from "../services/transferExport.js";
import { installationName } from "../services/transferPeer.js";
import { finalizeTransfer, releaseTransfer } from "../services/transferService.js";
import { requirePeer } from "./peer.js";

// Gemountet unter /api/peer/v1/transfers. "Eingehend" heisst: die andere Installation schickt uns Spulen; "Angebot": wir haben
// Spulen fuer sie bereitgestellt, die sie abholt.
export const peerTransfersRouter = Router();

const MAX_PENDING_PER_CONNECTION = 5;
const idSchema = z.string().uuid();
const incomingOptionsSchema = z.object({ photoSpoolIds: z.array(z.string()) });

const incomingOf = async (connection: PeerConnection, id: string): Promise<Transfer | null> =>
  prisma.transfer.findFirst({ where: { id, direction: "IN", connectionId: connection.id } });

// Vor dem Lesen eines grossen Inhalts: ohne Schluessel wird gar nicht erst gelesen
const peerOnly: RequestHandler = (req, _res, next) => {
  requirePeer(req).then(() => next(), next);
};

async function offerOf(connection: PeerConnection, req: Request): Promise<Transfer> {
  const transfer = await prisma.transfer.findFirst({
    where: { id: idSchema.parse(req.params.id), direction: "OUT", connectionId: connection.id, status: "PENDING" }
  });
  if (!transfer) {
    throw new AppError("NOT_FOUND", "Übergabe wurde nicht gefunden.");
  }
  return transfer;
}

// Threat-Model: Fremde oder eine andere Verbindung koennten Spulen einschleusen, fremde Angebote abholen oder als abgeholt melden
// (dann gelten Spulen als abgegeben). Erzwungen: Verbindungsschluessel, jede Uebergabe nur fuer ihre Verbindung (sonst 404),
// Eingehendes wartet auf die Bestaetigung eines Admins (hoechstens 5 offen), Fotos nur fuer Spulen der Uebergabe und nur Bilder.
// Negativ-Tests: tests/security/transfers.test.ts.
// SCOPE: global
peerTransfersRouter.post(
  "/",
  peerOnly,
  express.json({ limit: "25mb" }),
  asyncHandler(async (req, res) => {
    const connection = await requirePeer(req);
    const { bundle } = z.object({ bundle: transferBundleSchema }).strict().parse(req.body);
    const known = await prisma.transfer.findUnique({ where: { id_direction: { id: bundle.transferId, direction: "IN" } } });
    if (known) {
      if (known.connectionId !== connection.id) {
        throw new AppError("CONFLICT", "Diese Übergabe gibt es schon.");
      }
      sendData(res, { status: known.status });
      return;
    }
    if ((await prisma.transfer.count({ where: { connectionId: connection.id, direction: "IN", status: "PENDING" } })) >= MAX_PENDING_PER_CONNECTION) {
      throw new AppError("CONFLICT", "Beim Empfänger warten schon zu viele Übergaben auf eine Entscheidung.");
    }
    await prisma.transfer.create({
      data: {
        id: bundle.transferId,
        direction: "IN",
        connectionId: connection.id,
        peerName: connection.name,
        inventoryName: bundle.inventory?.name ?? "Einzelne Spulen",
        spoolCount: bundle.spools.length,
        spoolIds: bundle.spools.map((spool) => spool.id),
        payload: bundle as unknown as Prisma.InputJsonObject,
        createdByName: connection.name
      }
    });
    sendData(res, { status: "PENDING" }, 201);
  })
);

// SCOPE: global
peerTransfersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const connection = await requirePeer(req);
    const offers = await prisma.transfer.findMany({
      where: { connectionId: connection.id, direction: "OUT", status: "PENDING" },
      select: { id: true, inventoryName: true, spoolCount: true, createdAt: true },
      take: 50
    });
    sendData(res, offers);
  })
);

// SCOPE: global
peerTransfersRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const transfer = await incomingOf(await requirePeer(req), idSchema.parse(req.params.id));
    sendData(res, { status: transfer?.status ?? "UNKNOWN" });
  })
);

// SCOPE: global
peerTransfersRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const connection = await requirePeer(req);
    const id = idSchema.parse(req.params.id);
    const transfer = await incomingOf(connection, id);
    if (transfer) {
      await releaseTransfer(transfer, "CANCELLED", null);
    }
    sendData(res, { status: (await incomingOf(connection, id))?.status ?? "UNKNOWN" });
  })
);

// SCOPE: global
peerTransfersRouter.put(
  "/:id/photos/:spoolId",
  peerOnly,
  express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: MAX_PHOTO_BYTES }),
  asyncHandler(async (req, res) => {
    const transfer = await incomingOf(await requirePeer(req), idSchema.parse(req.params.id));
    const spoolId = idSchema.parse(req.params.spoolId);
    const allowed = transfer?.status === "COMPLETED" && incomingOptionsSchema.parse(transfer.options).photoSpoolIds.includes(spoolId);
    const body: unknown = req.body;
    if (!allowed || !(await prisma.spool.findFirst({ where: { id: spoolId, photoUrl: null }, select: { id: true } }))) {
      throw new AppError("NOT_FOUND", "Spule wurde nicht gefunden.");
    }
    if (!Buffer.isBuffer(body) || detectImageType(body) === null) {
      throw new AppError("VALIDATION_ERROR", "Bitte ein Bild im Format JPEG, PNG oder WebP hochladen.");
    }
    await savePhoto(spoolId, body);
    await prisma.spool.update({ where: { id: spoolId }, data: { photoUrl: `/api/spools/${spoolId}/photo?v=${Date.now()}` } });
    sendData(res, { saved: true });
  })
);

// SCOPE: global
peerTransfersRouter.get(
  "/:id/bundle",
  asyncHandler(async (req, res) => {
    const transfer = await offerOf(await requirePeer(req), req);
    sendData(res, await buildBundle(transfer, await installationName()));
  })
);

// SCOPE: global
peerTransfersRouter.get(
  "/:id/photos/:spoolId",
  asyncHandler(async (req, res) => {
    const transfer = await offerOf(await requirePeer(req), req);
    const spoolId = idSchema.parse(req.params.spoolId);
    const photo = spoolIdsOf(transfer).includes(spoolId) ? await readPhoto(spoolId) : null;
    const type = photo ? detectImageType(photo) : null;
    if (!photo || !type) {
      throw new AppError("NOT_FOUND", "Foto wurde nicht gefunden.");
    }
    res.type(type).send(photo);
  })
);

// SCOPE: global
peerTransfersRouter.post(
  "/:id/claim",
  asyncHandler(async (req, res) => {
    const transfer = await offerOf(await requirePeer(req), req);
    await prisma.transfer.update({ where: { id_direction: { id: transfer.id, direction: "OUT" } }, data: { claimedAt: new Date() } });
    sendData(res, { status: "PENDING" });
  })
);

// SCOPE: global
peerTransfersRouter.post(
  "/:id/release",
  asyncHandler(async (req, res) => {
    const transfer = await offerOf(await requirePeer(req), req);
    await prisma.transfer.update({ where: { id_direction: { id: transfer.id, direction: "OUT" } }, data: { claimedAt: null } });
    sendData(res, { status: "PENDING" });
  })
);

// SCOPE: global
peerTransfersRouter.post(
  "/:id/result",
  asyncHandler(async (req, res) => {
    const transfer = await offerOf(await requirePeer(req), req);
    const { accepted } = z.object({ accepted: z.boolean() }).strict().parse(req.body);
    if (accepted) {
      await finalizeTransfer(transfer, null);
    } else {
      await releaseTransfer(transfer, "REJECTED", null);
    }
    sendData(res, { status: accepted ? "COMPLETED" : "REJECTED" });
  })
);
