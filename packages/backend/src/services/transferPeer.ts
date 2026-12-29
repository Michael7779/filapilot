import type { PeerConnection, Transfer, User } from "@prisma/client";
import {
  transferBundleSchema,
  transferResultSchema,
  type AcceptTransferInput,
  type TransferBundle,
  type TransferPreview,
  type TransferResult
} from "@filapilot/shared";
import { z } from "zod";
import { AppError } from "../lib/apiResult.js";
import { logger } from "../logger.js";
import { prisma } from "../prisma.js";
import type { AuditActor } from "./auditService.js";
import { peerJson, sendOnConnection } from "./peerClient.js";
import { detectImageType, readPhoto, savePhoto } from "./spoolPhotoService.js";
import { buildBundle, spoolIdsOf } from "./transferExport.js";
import { completedImport, importBundle, previewImport } from "./transferImport.js";
import { finalizeTransfer, releaseTransfer } from "./transferService.js";

// Verschieben ueber eine Verbindung. Nur die mitnutzende Installation (CLIENT) kann die andere erreichen, deshalb gehen beide
// Richtungen von ihr aus: eigene Pakete schickt sie hin, Angebote des Gastgebers holt sie ab.

type Actor = Pick<User, "id" | "role" | "username">;

const BASE = "/api/peer/v1/transfers";
const PUSH_TIMEOUT_MS = 120_000;

export const statusSchema = z.object({ status: z.enum(["PENDING", "COMPLETED", "CANCELLED", "REJECTED", "UNKNOWN"]) });

export const offerSchema = z.object({ id: z.string().uuid(), inventoryName: z.string(), spoolCount: z.number().int(), createdAt: z.string() });
export type Offer = z.infer<typeof offerSchema> & { connectionId: string; connectionName: string };

export async function installationName(): Promise<string> {
  const connection = await prisma.peerConnection.findFirst({ select: { createdByName: true }, orderBy: { createdAt: "asc" } });
  return connection ? `FilaPilot von ${connection.createdByName}` : "FilaPilot";
}

export async function findClientConnection(connectionId: string): Promise<PeerConnection> {
  const connection = await prisma.peerConnection.findFirst({ where: { id: connectionId, direction: "CLIENT", enabled: true } });
  if (!connection) {
    throw new AppError("NOT_FOUND", "Verbindung wurde nicht gefunden.");
  }
  return connection;
}

export async function pushBundle(connection: PeerConnection, transfer: Transfer): Promise<void> {
  const bundle = await buildBundle(transfer, await installationName());
  await peerJson(connection, { method: "POST", path: BASE, json: { bundle }, timeoutMs: PUSH_TIMEOUT_MS }, statusSchema);
}

// Fotos nachliefern, nachdem die Spulen drueben angelegt sind. Ein einzelnes Foto, das nicht ankommt, haelt nichts auf.
async function pushPhotos(connection: PeerConnection, transfer: Transfer): Promise<void> {
  for (const spoolId of spoolIdsOf(transfer)) {
    const photo = await readPhoto(spoolId);
    const type = photo ? detectImageType(photo) : null;
    if (!photo || !type) {
      continue;
    }
    try {
      await sendOnConnection(connection, { method: "PUT", path: `${BASE}/${transfer.id}/photos/${spoolId}`, body: photo, contentType: type, timeoutMs: PUSH_TIMEOUT_MS });
    } catch (err) {
      logger.warn("Foto konnte nicht uebertragen werden", { spoolId, err });
    }
  }
}

// Absender (CLIENT): nachsehen, ob der Empfaenger entschieden hat.
export async function syncOutgoing(transfer: Transfer, actor: AuditActor): Promise<void> {
  if (transfer.status !== "PENDING" || !transfer.connectionId) {
    return;
  }
  const connection = await findClientConnection(transfer.connectionId);
  const { status } = await peerJson(connection, { method: "GET", path: `${BASE}/${transfer.id}` }, statusSchema);
  if (status === "COMPLETED") {
    await pushPhotos(connection, transfer);
    await finalizeTransfer(transfer, actor);
  } else if (status === "REJECTED") {
    await releaseTransfer(transfer, "REJECTED", actor);
  } else if (status === "UNKNOWN") {
    // Beim ersten Versuch nicht angekommen
    await pushBundle(connection, transfer);
  }
}

export async function cancelOutgoing(transfer: Transfer, actor: AuditActor): Promise<void> {
  const connection = transfer.connectionId ? await prisma.peerConnection.findUnique({ where: { id: transfer.connectionId } }) : null;
  if (connection?.direction === "CLIENT" && connection.enabled) {
    const { status } = await peerJson(connection, { method: "DELETE", path: `${BASE}/${transfer.id}` }, statusSchema);
    if (status === "COMPLETED") {
      await syncOutgoing(transfer, actor);
      throw new AppError("CONFLICT", "Die Spulen sind drüben schon angekommen. Das Verschieben wurde abgeschlossen.");
    }
  }
  // Gastgeber als Absender: waehrend die andere Seite gerade einspielt, nicht zurueckziehen
  if (connection?.direction === "HOST" && transfer.claimedAt && Date.now() - transfer.claimedAt.getTime() < 60 * 60 * 1000) {
    throw new AppError("CONFLICT", "Die andere Installation spielt die Spulen gerade ein. Versuche es später noch einmal.");
  }
  await releaseTransfer(transfer, "CANCELLED", actor);
}

// Empfaenger (CLIENT): was der Gastgeber anbietet
export async function listOffers(): Promise<Offer[]> {
  const connections = await prisma.peerConnection.findMany({ where: { direction: "CLIENT", enabled: true } });
  const lists = await Promise.all(
    connections.map(async (connection) => {
      try {
        const offers = await peerJson(connection, { method: "GET", path: BASE }, z.array(offerSchema));
        return offers.map((offer) => ({ ...offer, connectionId: connection.id, connectionName: connection.name }));
      } catch (err) {
        logger.warn("Angebote einer Verbindung konnten nicht geladen werden", { connectionId: connection.id, err });
        return [];
      }
    })
  );
  return lists.flat();
}

async function fetchBundle(connection: PeerConnection, id: string): Promise<TransferBundle> {
  const bundle = await peerJson(connection, { method: "GET", path: `${BASE}/${id}/bundle`, timeoutMs: PUSH_TIMEOUT_MS }, transferBundleSchema);
  if (bundle.transferId !== id) {
    throw new AppError("UPSTREAM_ERROR", "Die andere Installation hat ein falsches Paket geliefert.");
  }
  return bundle;
}

export async function previewOffer(user: Actor, connectionId: string, id: string): Promise<TransferPreview> {
  return previewImport(user, await fetchBundle(await findClientConnection(connectionId), id));
}

async function fetchPhotos(connection: PeerConnection, id: string, spoolIds: string[]): Promise<void> {
  for (const spoolId of spoolIds) {
    try {
      const response = await sendOnConnection(connection, { method: "GET", path: `${BASE}/${id}/photos/${spoolId}`, timeoutMs: PUSH_TIMEOUT_MS });
      if (response.status === 200 && detectImageType(response.body)) {
        await savePhoto(spoolId, response.body);
        await prisma.spool.update({ where: { id: spoolId }, data: { photoUrl: `/api/spools/${spoolId}/photo?v=${Date.now()}` } });
      }
    } catch (err) {
      logger.warn("Foto konnte nicht geholt werden", { spoolId, err });
    }
  }
}

const report = (connection: PeerConnection, id: string, action: "claim" | "release" | "result", json?: object) =>
  peerJson(connection, { method: "POST", path: `${BASE}/${id}/${action}`, json: json ?? {} }, statusSchema);

export async function acceptOffer(user: Actor, connectionId: string, id: string, input: AcceptTransferInput, actor: AuditActor): Promise<TransferResult> {
  const connection = await findClientConnection(connectionId);
  let result = await completedImport(id);
  if (!result) {
    await report(connection, id, "claim");
    try {
      const bundle = await fetchBundle(connection, id);
      result = await importBundle(user, bundle, input, { connectionId, peerName: connection.name }, actor);
    } catch (err) {
      await report(connection, id, "release").catch((release: unknown) => logger.warn("Angebot konnte nicht freigegeben werden", { err: release }));
      throw err;
    }
    await fetchPhotos(connection, id, result.photoSpoolIds);
  }
  // Scheitert nur die Rueckmeldung, holt ein erneutes "Annehmen" sie nach
  await report(connection, id, "result", { accepted: true });
  return transferResultSchema.parse(result);
}

export async function rejectOffer(connectionId: string, id: string): Promise<void> {
  await report(await findClientConnection(connectionId), id, "result", { accepted: false });
}
