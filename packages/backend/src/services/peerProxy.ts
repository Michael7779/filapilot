import type { PeerConnection } from "@prisma/client";
import { inventorySchema, peerMeSchema, type RemoteSource } from "@filapilot/shared";
import { z } from "zod";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { isPlainPath } from "./peerAllowlist.js";
import { parseJson, peerError, peerJson, sendOnConnection, type PeerResponse } from "./peerClient.js";
import { detectImageType } from "./spoolPhotoService.js";

// Reicht Aufrufe der eigenen Konten an den Gastgeber weiter. Threat-Model: Die Gegenstelle koennte Inhalte liefern, die in dieser
// Oberflaeche schaden (HTML/SVG mit Skript, fremde Adressen in Bild- oder Link-Feldern). Erzwungen: nur JSON, gepruefte Bilder und
// wenige Dateiarten zum Herunterladen; Adressfelder nur als https bzw. als eigener Foto-Pfad.

const LIST_TIMEOUT_MS = 5000;
// Ein stummer Drucker wird beim Gastgeber erst nach 15-20 s aufgegeben; frueher abzubrechen hiesse faelschlich "Gastgeber weg"
const CAMERA_TIMEOUT_MS = 30_000;
const CAMERA_FRAME_MS = 2500;
// So lange darf eine Person ein fremd abgeholtes Kamerabild mitbenutzen, bevor ihre Berechtigung neu geprueft wird.
const CAMERA_GRANT_MS = 10_000;
const MAX_DEPTH = 30;

const DOWNLOAD_TYPES = new Set(["application/json", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]);
const PHOTO_URL = /^\/api(\/spools\/[0-9a-fA-F-]{36}\/photo(\?v=\d{1,20})?)$/;
const CAMERA_PATH = /^\/printers\/([0-9a-fA-F-]{36})\/camera\/frame$/;
const IMAGE_PATH = /^\/(spools\/[0-9a-fA-F-]{36}\/photo|printers\/[0-9a-fA-F-]{36}\/camera\/frame)$/;
const WEB_URL_KEYS = new Set(["shopUrl", "imageUrl", "url"]);

export interface ProxyRequest {
  method: string;
  path: string;
  query: string;
  body: Buffer | string | undefined;
  contentType: string | undefined;
}

export interface ProxyAnswer {
  status: number;
  contentType: string;
  disposition: string | null;
  body: Buffer;
}

export async function findUsableConnection(connectionId: string, userId: string): Promise<PeerConnection> {
  const connection = await prisma.peerConnection.findFirst({
    where: { id: connectionId, direction: "CLIENT", enabled: true, users: { some: { userId } } }
  });
  if (!connection) {
    throw new AppError("NOT_FOUND", "Diese Verbindung steht nicht zur Verfügung.");
  }
  return connection;
}

function cleanValue(value: unknown, key: string, connectionId: string, depth: number): unknown {
  if (depth > MAX_DEPTH) {
    throw new AppError("UPSTREAM_ERROR", "Die andere Installation hat unerwartete Daten geliefert.");
  }
  if (Array.isArray(value)) {
    return value.map((entry) => cleanValue(entry, key, connectionId, depth + 1));
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, cleanValue(entry, name, connectionId, depth + 1)]));
  }
  if (typeof value !== "string") {
    return value;
  }
  if (key === "photoUrl") {
    const match = PHOTO_URL.exec(value);
    return match ? `/api/remote/${connectionId}${match[1] ?? ""}` : null;
  }
  return WEB_URL_KEYS.has(key) && !value.startsWith("https://") ? null : value;
}

// Adressfelder der Gegenstelle auf harmlose Werte begrenzen.
export function cleanRemoteData(data: unknown, connectionId: string): unknown {
  return cleanValue(data, "", connectionId, 0);
}

function downloadAnswer(response: PeerResponse): ProxyAnswer {
  if (!DOWNLOAD_TYPES.has(response.contentType)) {
    throw new AppError("UPSTREAM_ERROR", "Die andere Installation hat eine unbekannte Dateiart geliefert.");
  }
  const name = /filename="([^"]{1,120})"/.exec(response.disposition ?? "")?.[1]?.replace(/[^A-Za-z0-9._-]/g, "_") ?? "download";
  return { status: 200, contentType: response.contentType, disposition: `attachment; filename="${name}"`, body: response.body };
}

function imageAnswer(response: PeerResponse): ProxyAnswer {
  const type = detectImageType(response.body);
  if (!type) {
    throw new AppError("UPSTREAM_ERROR", "Die andere Installation hat kein Bild geliefert.");
  }
  return { status: 200, contentType: type, disposition: null, body: response.body };
}

function toAnswer(response: PeerResponse, path: string, connectionId: string): ProxyAnswer {
  if (response.status < 400 && IMAGE_PATH.test(path) && response.contentType.startsWith("image/")) {
    return imageAnswer(response);
  }
  if (response.status < 400 && response.disposition?.startsWith("attachment")) {
    return downloadAnswer(response);
  }
  const payload = parseJson(response.body);
  if (response.status >= 400 || typeof payload !== "object" || payload === null || !("data" in payload)) {
    throw peerError(response.status, payload);
  }
  const body = JSON.stringify({ data: cleanRemoteData(payload.data, connectionId), error: null });
  return { status: response.status, contentType: "application/json", disposition: null, body: Buffer.from(body) };
}

interface CachedFrame {
  at: number;
  frame: Promise<ProxyAnswer>;
}

const frames = new Map<string, CachedFrame>();
const cameraGrants = new Map<string, number>();

// Ein Kamerabild je Drucker, egal wie viele zuschauen. Wer mitbenutzen darf, wurde kurz vorher vom Gastgeber bestaetigt.
async function cameraFrame(connection: PeerConnection, userId: string, printerId: string, load: () => Promise<ProxyAnswer>): Promise<ProxyAnswer> {
  const frameKey = `${connection.id}:${printerId}`;
  const grantKey = `${frameKey}:${userId}`;
  const cached = frames.get(frameKey);
  const allowed = (cameraGrants.get(grantKey) ?? 0) > Date.now() - CAMERA_GRANT_MS;
  if (cached && allowed && cached.at > Date.now() - CAMERA_FRAME_MS) {
    return cached.frame;
  }
  const frame = load();
  const answer = await frame;
  cameraGrants.set(grantKey, Date.now());
  frames.set(frameKey, { at: Date.now(), frame });
  return answer;
}

// Wartezeit beim Weiterreichen; undefined = die uebliche
export function forwardTimeoutMs(path: string): number | undefined {
  return CAMERA_PATH.test(path) ? CAMERA_TIMEOUT_MS : undefined;
}

export async function forwardToHost(connection: PeerConnection, userId: string, request: ProxyRequest): Promise<ProxyAnswer> {
  if (!isPlainPath(request.path)) {
    throw new AppError("NOT_FOUND", "Das gibt es nicht.");
  }
  const load = async (): Promise<ProxyAnswer> => {
    const response = await sendOnConnection(connection, {
      method: request.method,
      path: `/api/peer/v1/as/${userId}${request.path}${request.query}`,
      body: request.body,
      contentType: request.contentType,
      timeoutMs: forwardTimeoutMs(request.path)
    });
    return toAnswer(response, request.path, connection.id);
  };
  const printerId = request.method === "GET" ? CAMERA_PATH.exec(request.path)?.[1] : undefined;
  return printerId ? cameraFrame(connection, userId, printerId, load) : load();
}

async function describeSource(connection: PeerConnection, userId: string): Promise<RemoteSource> {
  const base = `/api/peer/v1/as/${userId}`;
  try {
    const me = await peerJson(connection, { method: "GET", path: `${base}/me`, timeoutMs: LIST_TIMEOUT_MS }, peerMeSchema);
    const inventories = await peerJson(connection, { method: "GET", path: `${base}/inventories`, timeoutMs: LIST_TIMEOUT_MS }, z.array(inventorySchema));
    return { connectionId: connection.id, name: connection.name, available: true, message: null, me, inventories };
  } catch (err) {
    const message = err instanceof AppError ? err.message : "Die andere Installation ist nicht erreichbar.";
    return { connectionId: connection.id, name: connection.name, available: false, message, me: null, inventories: [] };
  }
}

// Alle Verbindungen der Person mit dem, was sie dort darf. Eine nicht erreichbare Gegenstelle haelt die anderen nicht auf.
export async function listSources(userId: string): Promise<RemoteSource[]> {
  const connections = await prisma.peerConnection.findMany({
    where: { direction: "CLIENT", enabled: true, users: { some: { userId } } },
    orderBy: { name: "asc" }
  });
  return Promise.all(connections.map((connection) => describeSource(connection, userId)));
}
