import type { z } from "zod";
import { ERROR_CODES, normalizePeerUrl, type ErrorCode } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { decryptSecret } from "../lib/secretCrypto.js";
import { logger } from "../logger.js";

// Aufrufe zur anderen Installation. Threat-Model: Die Adresse legt nur ein Admin fest (https, http nur im privaten Netz). Die
// Gegenstelle gilt als nicht vertrauenswuerdig: keine Weiterleitungen (sonst liesse sich der Server zu beliebigen Zielen schicken),
// Zeit- und Groessengrenze, Antworten werden geprueft, ihr Schluessel steht nie im Log.

const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 25 * 1024 * 1024;
const MAX_MESSAGE_LENGTH = 300;

export interface PeerTarget {
  id: string;
  baseUrl: string | null;
  tokenEncrypted: string | null;
}

export interface PeerResponse {
  status: number;
  contentType: string;
  disposition: string | null;
  body: Buffer;
}

export interface PeerRequest {
  method: string;
  path: string;
  body?: Buffer | string | undefined;
  contentType?: string | undefined;
  token?: string | undefined;
  timeoutMs?: number | undefined;
}

export function unreachable(): AppError {
  return new AppError("UPSTREAM_ERROR", "Die andere Installation ist nicht erreichbar.");
}

async function readLimited(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      throw new AppError("UPSTREAM_ERROR", "Die Antwort der anderen Installation ist zu groß.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function sendToPeer(baseUrl: string, request: PeerRequest): Promise<PeerResponse> {
  const origin = normalizePeerUrl(baseUrl);
  if (!origin) {
    throw new AppError("CONFLICT", "Die Adresse der Verbindung ist ungültig.");
  }
  try {
    const response = await fetch(`${origin}${request.path}`, {
      method: request.method,
      redirect: "error",
      signal: AbortSignal.timeout(request.timeoutMs ?? TIMEOUT_MS),
      headers: {
        ...(request.token ? { Authorization: `Bearer ${request.token}` } : {}),
        ...(request.contentType ? { "Content-Type": request.contentType } : {})
      },
      ...(request.body !== undefined ? { body: request.body } : {})
    });
    return {
      status: response.status,
      contentType: (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "",
      disposition: response.headers.get("content-disposition"),
      body: await readLimited(response)
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    logger.warn("Verbundene Installation nicht erreichbar", { origin, reason: err instanceof Error ? err.name : "unbekannt" });
    throw unreachable();
  }
}

// Der Schluessel einer Verbindung; nach einem Umzug (anderes SESSION_SECRET) ist er nicht mehr lesbar.
export function tokenOf(target: PeerTarget): string {
  try {
    return decryptSecret(target.tokenEncrypted ?? "");
  } catch {
    throw new AppError("CONFLICT", "Der Schlüssel dieser Verbindung ist nicht mehr lesbar. Bitte die Verbindung neu einrichten.");
  }
}

export function sendOnConnection(target: PeerTarget, request: PeerRequest): Promise<PeerResponse> {
  return sendToPeer(target.baseUrl ?? "", { ...request, token: tokenOf(target) });
}

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value);
}

export function parseJson(body: Buffer): unknown {
  try {
    return JSON.parse(body.toString("utf8")) as unknown;
  } catch {
    throw new AppError("UPSTREAM_ERROR", "Die andere Installation hat unverständlich geantwortet.");
  }
}

// Ein Fehler der Gegenstelle als eigener Fehler. 401 wird zu 403: die eigene Oberflaeche wuerde sonst die eigene Anmeldung verwerfen.
export function peerError(status: number, payload: unknown): AppError {
  if (status === 401) {
    return new AppError("FORBIDDEN", "Die Verbindung wurde vom Gastgeber beendet oder angehalten.");
  }
  const error = typeof payload === "object" && payload !== null && "error" in payload ? payload.error : null;
  if (typeof error === "object" && error !== null && "code" in error && "message" in error && isErrorCode(error.code) && typeof error.message === "string") {
    return new AppError(error.code, error.message.slice(0, MAX_MESSAGE_LENGTH));
  }
  return new AppError("UPSTREAM_ERROR", "Die andere Installation hat mit einem Fehler geantwortet.");
}

// Die Nutzdaten aus dem { data, error }-Umschlag, gegen das erwartete Schema geprueft.
export function unwrap<T>(response: PeerResponse, schema: z.ZodType<T>): T {
  const payload = parseJson(response.body);
  if (response.status >= 400 || typeof payload !== "object" || payload === null || !("data" in payload)) {
    throw peerError(response.status, payload);
  }
  const parsed = schema.safeParse(payload.data);
  if (!parsed.success) {
    throw new AppError("UPSTREAM_ERROR", "Die andere Installation hat unerwartete Daten geliefert. Sind beide auf dem neuesten Stand?");
  }
  return parsed.data;
}

export async function peerJson<T>(target: PeerTarget, request: PeerRequest & { json?: unknown }, schema: z.ZodType<T>): Promise<T> {
  const { json, ...rest } = request;
  const response = await sendOnConnection(target, {
    ...rest,
    ...(json !== undefined ? { body: JSON.stringify(json), contentType: "application/json" } : {})
  });
  return unwrap(response, schema);
}
