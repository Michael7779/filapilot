import { Router, type Request } from "express";
import type { PeerConnection } from "@prisma/client";
import { rateLimit } from "express-rate-limit";
import { pairRequestSchema, peerPersonsRequestSchema } from "@filapilot/shared";
import { AppError, sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { authenticatePeer, redeemInvite } from "../services/peerConnectionService.js";
import { syncPersons } from "../services/peerPersonService.js";

// Die Schnittstelle zwischen zwei Installationen (ausser dem Weiterreichen im Namen einer Person, siehe middleware/peerGateway.ts).
export const peerRouter = Router();

const pairLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 10_000 : 20,
  standardHeaders: true,
  legacyHeaders: false
});

export async function requirePeer(req: Request): Promise<PeerConnection> {
  const connection = await authenticatePeer(req.headers.authorization);
  if (!connection) {
    throw new AppError("UNAUTHORIZED", "Ungültiger oder widerrufener Verbindungsschlüssel.");
  }
  return connection;
}

// Threat-Model: Fremde aus dem Internet probieren Einladungscodes oder Schluessel. Erzwungen: Code mit 256 Bit, einmal und 24 Stunden
// gueltig, nur als Pruefsumme gespeichert, Versuche begrenzt; alles andere braucht den Schluessel. Die Gegenstelle kann nur ihre
// eigene Personenliste melden, nie Freigaben vergeben. Negativ-Tests: tests/security/peerConnection.test.ts.
// SCOPE: global
peerRouter.post(
  "/pair",
  pairLimiter,
  asyncHandler(async (req, res) => {
    const input = pairRequestSchema.parse(req.body);
    sendData(res, await redeemInvite(input.code, input.version, input.protocol));
  })
);

// SCOPE: global (nur mit Verbindungsschluessel)
peerRouter.put(
  "/persons",
  asyncHandler(async (req, res) => {
    const connection = await requirePeer(req);
    const { persons } = peerPersonsRequestSchema.parse(req.body);
    await syncPersons(connection, persons);
    sendData(res, { count: persons.length });
  })
);
