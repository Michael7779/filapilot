import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import { sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { findUsableConnection, forwardToHost, listSources, type ProxyRequest } from "../services/peerProxy.js";
import { MAX_PHOTO_BYTES } from "../services/spoolPhotoService.js";

export const remoteRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const idSchema = z.string().uuid();
const WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

function toProxyRequest(req: Request): ProxyRequest {
  const [path = "/", ...query] = req.url.split("?");
  const raw: unknown = req.body;
  const image = Buffer.isBuffer(raw);
  const body = image ? raw : JSON.stringify(raw ?? {});
  const withBody = WITH_BODY.has(req.method);
  const contentType = image ? String(req.headers["content-type"]) : "application/json";
  return {
    method: req.method,
    path,
    query: query.length > 0 ? `?${query.join("?")}` : "",
    body: withBody ? body : undefined,
    contentType: withBody ? contentType : undefined
  };
}

async function forward(req: Request, res: Response): Promise<void> {
  const user = getAuthenticatedUser(req);
  const connection = await findUsableConnection(idSchema.parse(req.params.connectionId), user.id);
  const answer = await forwardToHost(connection, user.id, toProxyRequest(req));
  res.status(answer.status);
  res.setHeader("Content-Type", answer.contentType === "application/json" || answer.contentType === "text/csv" ? `${answer.contentType}; charset=utf-8` : answer.contentType);
  res.setHeader("Cache-Control", "private, no-store");
  if (answer.disposition) {
    res.setHeader("Content-Disposition", answer.disposition);
  }
  res.send(answer.body);
}

// Threat-Model: Anonym oder ein Konto ohne Freigabe fuer die Verbindung koennte darueber das Lager beim Gastgeber nutzen, oder ueber
// den Pfad andere Ziele ansprechen. Erzwungen: Anmeldung, das Konto muss beim Admin fuer diese Verbindung eingetragen sein (sonst
// 404), nur einfache Pfade, die Gegenstelle prueft die Rechte selbst. Negativ-Tests: tests/security/peerConnection.test.ts.
// SCOPE: user
remoteRouter.get(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    sendData(res, await listSources(getAuthenticatedUser(req).id));
  })
);

// SCOPE: user
remoteRouter.use(
  "/:connectionId",
  ...requireActiveUser,
  express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: MAX_PHOTO_BYTES }),
  asyncHandler(forward)
);
