import crypto from "node:crypto";
import type { PeerConnection } from "@prisma/client";
import {
  PEER_INVITE_HOURS,
  PEER_INVITE_PREFIX,
  PEER_PROTOCOL,
  normalizePeerUrl,
  pairResponseSchema,
  type CreatePeerInviteInput,
  type JoinPeerInput,
  type PeerConnectionView,
  type UpdatePeerConnectionInput
} from "@filapilot/shared";
import { z } from "zod";
import { AppError } from "../lib/apiResult.js";
import { APP_VERSION } from "../lib/appVersion.js";
import { omitUndefined } from "../lib/omitUndefined.js";
import { encryptSecret } from "../lib/secretCrypto.js";
import { logger } from "../logger.js";
import { prisma } from "../prisma.js";
import { hashToken } from "./authService.js";
import { peerJson, sendToPeer, unwrap } from "./peerClient.js";
import { listPersons } from "./peerPersonService.js";

const SEEN_UPDATE_INTERVAL_MS = 60_000;
const inviteSchema = z.object({ u: z.string(), c: z.string().min(20).max(200) });

function randomSecret(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export async function toConnectionView(row: PeerConnection & { users?: { userId: string }[] }): Promise<PeerConnectionView> {
  const users = row.users ?? (await prisma.peerUser.findMany({ where: { connectionId: row.id }, select: { userId: true } }));
  return {
    id: row.id,
    direction: row.direction,
    name: row.name,
    baseUrl: row.baseUrl,
    enabled: row.enabled,
    pending: row.direction === "HOST" && row.tokenHash === null,
    inviteExpiresAt: row.inviteExpiresAt,
    lastSeenAt: row.lastSeenAt,
    peerVersion: row.peerVersion,
    userIds: users.map((user) => user.userId),
    persons: row.direction === "HOST" ? await listPersons(row.id) : []
  };
}

export async function listConnections(): Promise<PeerConnectionView[]> {
  const rows = await prisma.peerConnection.findMany({ include: { users: { select: { userId: true } } }, orderBy: { createdAt: "asc" } });
  return Promise.all(rows.map((row) => toConnectionView(row)));
}

export async function findConnectionOrThrow(id: string): Promise<PeerConnection> {
  const connection = await prisma.peerConnection.findUnique({ where: { id } });
  if (!connection) {
    throw new AppError("NOT_FOUND", "Verbindung wurde nicht gefunden.");
  }
  return connection;
}

// Der Einladungscode enthaelt die Adresse des Gastgebers und ein einmal verwendbares Geheimnis - mehr muss niemand abtippen.
export async function createInvite(createdByName: string, input: CreatePeerInviteInput): Promise<{ connection: PeerConnectionView; code: string }> {
  const secret = randomSecret();
  const row = await prisma.peerConnection.create({
    data: {
      direction: "HOST",
      name: input.name,
      inviteHash: hashToken(secret),
      inviteExpiresAt: new Date(Date.now() + PEER_INVITE_HOURS * 60 * 60 * 1000),
      createdByName
    }
  });
  const code = PEER_INVITE_PREFIX + Buffer.from(JSON.stringify({ u: input.publicUrl, c: secret })).toString("base64url");
  return { connection: await toConnectionView(row), code };
}

function readInvite(code: string): { url: string; secret: string } {
  const invalid = new AppError("VALIDATION_ERROR", "Das ist kein gültiger Einladungscode.");
  if (!code.startsWith(PEER_INVITE_PREFIX)) {
    throw invalid;
  }
  try {
    const parsed = inviteSchema.parse(JSON.parse(Buffer.from(code.slice(PEER_INVITE_PREFIX.length), "base64url").toString("utf8")));
    const url = normalizePeerUrl(parsed.u);
    if (!url) {
      throw invalid;
    }
    return { url, secret: parsed.c };
  } catch {
    throw invalid;
  }
}

function assertProtocol(protocol: number): void {
  if (protocol !== PEER_PROTOCOL) {
    throw new AppError(
      "CONFLICT",
      protocol > PEER_PROTOCOL
        ? "Die andere Installation ist neuer. Bitte zuerst diese Installation aktualisieren."
        : "Die andere Installation ist älter. Bitte sie zuerst aktualisieren."
    );
  }
}

// CLIENT: Einladung beim Gastgeber einloesen.
export async function joinPeer(createdByName: string, input: JoinPeerInput): Promise<PeerConnectionView> {
  const { url, secret } = readInvite(input.code);
  const response = await sendToPeer(url, {
    method: "POST",
    path: "/api/peer/v1/pair",
    contentType: "application/json",
    body: JSON.stringify({ code: secret, version: APP_VERSION, protocol: PEER_PROTOCOL })
  });
  const paired = unwrap(response, pairResponseSchema);
  assertProtocol(paired.protocol);
  const row = await prisma.peerConnection.create({
    data: {
      direction: "CLIENT",
      name: input.name,
      baseUrl: url,
      tokenEncrypted: encryptSecret(paired.token),
      peerVersion: paired.version,
      lastSeenAt: new Date(),
      createdByName
    }
  });
  return toConnectionView(row);
}

// HOST: eine Einladung einloesen. Die Zeile wird nur geaendert, solange sie noch offen ist - so gewinnt genau ein Aufruf.
export async function redeemInvite(code: string, version: string, protocol: number): Promise<{ token: string; version: string; protocol: number }> {
  assertProtocol(protocol);
  const token = randomSecret();
  const claimed = await prisma.peerConnection.updateMany({
    where: { direction: "HOST", inviteHash: hashToken(code), tokenHash: null, inviteExpiresAt: { gt: new Date() } },
    data: { tokenHash: hashToken(token), inviteHash: null, inviteExpiresAt: null, peerVersion: version, lastSeenAt: new Date() }
  });
  if (claimed.count !== 1) {
    throw new AppError("CONFLICT", "Diese Einladung ist abgelaufen oder wurde schon eingelöst.");
  }
  return { token, version: APP_VERSION, protocol: PEER_PROTOCOL };
}

// HOST: wer mit diesem Schluessel anklopft (null = unbekannt oder angehalten).
export async function authenticatePeer(authorization: string | undefined): Promise<PeerConnection | null> {
  const token = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(authorization ?? "")?.[1];
  if (!token) {
    return null;
  }
  const connection = await prisma.peerConnection.findFirst({ where: { direction: "HOST", tokenHash: hashToken(token), enabled: true } });
  if (connection && (!connection.lastSeenAt || Date.now() - connection.lastSeenAt.getTime() > SEEN_UPDATE_INTERVAL_MS)) {
    await prisma.peerConnection.update({ where: { id: connection.id }, data: { lastSeenAt: new Date() } });
  }
  return connection;
}

export async function updateConnection(id: string, input: UpdatePeerConnectionInput): Promise<PeerConnectionView> {
  const connection = await findConnectionOrThrow(id);
  if (input.baseUrl !== undefined && connection.direction !== "CLIENT") {
    throw new AppError("VALIDATION_ERROR", "Nur die mitnutzende Seite hat eine Adresse.");
  }
  return toConnectionView(await prisma.peerConnection.update({ where: { id }, data: omitUndefined(input) }));
}

// Dem Gastgeber melden, welche Personen die Verbindung nutzen (Namen aus der Datenbank).
export async function pushPersons(connection: PeerConnection): Promise<void> {
  const users = await prisma.peerUser.findMany({ where: { connectionId: connection.id }, include: { user: { select: { id: true, username: true } } } });
  await peerJson(
    connection,
    { method: "PUT", path: "/api/peer/v1/persons", json: { persons: users.map((entry) => ({ id: entry.user.id, name: entry.user.username })) } },
    z.object({ count: z.number() })
  );
}

// CLIENT: eigene Konten, die die Verbindung benutzen duerfen. Erst wenn der Gastgeber sie kennt, wird gespeichert.
export async function setPeerUsers(id: string, userIds: string[]): Promise<PeerConnectionView> {
  const connection = await findConnectionOrThrow(id);
  if (connection.direction !== "CLIENT") {
    throw new AppError("NOT_FOUND", "Verbindung wurde nicht gefunden.");
  }
  const users = await prisma.user.findMany({ where: { id: { in: userIds }, isGuest: false }, select: { id: true, username: true } });
  if (users.length !== new Set(userIds).size) {
    throw new AppError("VALIDATION_ERROR", "Unbekanntes Konto.");
  }
  await peerJson(
    connection,
    { method: "PUT", path: "/api/peer/v1/persons", json: { persons: users.map((user) => ({ id: user.id, name: user.username })) } },
    z.object({ count: z.number() })
  );
  await prisma.$transaction([
    prisma.peerUser.deleteMany({ where: { connectionId: id } }),
    prisma.peerUser.createMany({ data: users.map((user) => ({ connectionId: id, userId: user.id })) })
  ]);
  return toConnectionView(connection);
}

// Nach dem Loeschen eines Kontos: dem Gastgeber die neue Liste melden. Scheitert das, bleibt nur der Eintrag beim Gastgeber stehen -
// benutzen kann ihn niemand mehr, weil diese Installation fuer das geloeschte Konto nichts mehr weiterreicht.
export async function pushPersonsToAll(connectionIds: string[]): Promise<void> {
  const connections = await prisma.peerConnection.findMany({ where: { id: { in: connectionIds }, direction: "CLIENT", enabled: true } });
  for (const connection of connections) {
    await pushPersons(connection).catch((err: unknown) => {
      logger.warn("Personenliste konnte dem Gastgeber nicht gemeldet werden", { connectionId: connection.id, err });
    });
  }
}

export async function deleteConnection(id: string): Promise<PeerConnection> {
  const connection = await findConnectionOrThrow(id);
  if (connection.direction === "CLIENT") {
    // Der Gastgeber soll die Freigaben gleich zuruecknehmen; ist er nicht erreichbar, endet die Verbindung trotzdem hier.
    await peerJson(connection, { method: "PUT", path: "/api/peer/v1/persons", json: { persons: [] } }, z.object({ count: z.number() })).catch(
      () => undefined
    );
    await prisma.peerConnection.delete({ where: { id } });
  } else {
    await deleteWithGuests(id);
  }
  return connection;
}

// Gastgeber: mit der Verbindung verschwinden auch die Gastkonten
async function deleteWithGuests(id: string): Promise<void> {
  const guests = await prisma.peerPerson.findMany({ where: { connectionId: id }, select: { userId: true } });
  await prisma.$transaction([
    prisma.user.deleteMany({ where: { id: { in: guests.map((guest) => guest.userId) }, isGuest: true } }),
    prisma.peerConnection.delete({ where: { id } })
  ]);
}
