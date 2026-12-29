import { Router, type Request } from "express";
import { z } from "zod";
import {
  createPeerInviteInputSchema,
  joinPeerInputSchema,
  peerGrantsInputSchema,
  setPeerUsersInputSchema,
  updatePeerConnectionInputSchema
} from "@filapilot/shared";
import { AppError, sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged, requireRole } from "../middleware/auth.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import {
  createInvite,
  deleteConnection,
  findConnectionOrThrow,
  joinPeer,
  listConnections,
  setPeerUsers,
  updateConnection
} from "../services/peerConnectionService.js";
import { setGrants } from "../services/peerPersonService.js";

export const connectionsRouter = Router();

const requireAdmin = [requireAuth, requirePasswordAlreadyChanged, requireRole("ADMIN")] as const;
const idSchema = z.string().uuid();

async function audit(req: Request, entityId: string, description: string): Promise<void> {
  await recordAudit({ actor: actorFromRequest(req), action: "EVENT", area: "SETTINGS", entityId, description });
}

// Threat-Model: Eine Verbindung oeffnet den Zugang fuer eine fremde Installation bzw. laesst diesen Server zu einer Adresse
// verbinden. Erzwungen: nur Admins (401/403), Adressen nur https (http nur im privaten Netz), Einladungen einmalig und befristet,
// Gaeste erhalten nie die Besitzer-Rolle, Schluessel verlassen den Server nach dem Einloesen nie. Jeder Schritt steht im Protokoll.
// Negativ-Tests: tests/security/peerConnection.test.ts.
// SCOPE: global
connectionsRouter.get(
  "/",
  ...requireAdmin,
  asyncHandler(async (_req, res) => {
    sendData(res, await listConnections());
  })
);

// SCOPE: global
connectionsRouter.post(
  "/invites",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const input = createPeerInviteInputSchema.parse(req.body);
    const invite = await createInvite(getAuthenticatedUser(req).username, input);
    await audit(req, invite.connection.id, `Einladung für „${input.name}“ erzeugt`);
    sendData(res, invite, 201);
  })
);

// SCOPE: global
connectionsRouter.post(
  "/join",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const input = joinPeerInputSchema.parse(req.body);
    const connection = await joinPeer(getAuthenticatedUser(req).username, input);
    await audit(req, connection.id, `Mit „${input.name}“ verbunden (${connection.baseUrl ?? ""})`);
    sendData(res, connection, 201);
  })
);

// SCOPE: global
connectionsRouter.patch(
  "/:id",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const connection = await updateConnection(idSchema.parse(req.params.id), updatePeerConnectionInputSchema.parse(req.body));
    await audit(req, connection.id, `Verbindung „${connection.name}“ geändert (${connection.enabled ? "aktiv" : "angehalten"})`);
    sendData(res, connection);
  })
);

// SCOPE: global
connectionsRouter.delete(
  "/:id",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const connection = await deleteConnection(idSchema.parse(req.params.id));
    await audit(req, connection.id, `Verbindung „${connection.name}“ getrennt`);
    sendData(res, { deleted: true });
  })
);

// SCOPE: global
connectionsRouter.put(
  "/:id/users",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const { userIds } = setPeerUsersInputSchema.parse(req.body);
    const connection = await setPeerUsers(idSchema.parse(req.params.id), userIds);
    await audit(req, connection.id, `Verbindung „${connection.name}“: ${connection.userIds.length} Konten freigeschaltet`);
    sendData(res, connection);
  })
);

// SCOPE: global
connectionsRouter.put(
  "/:id/persons/:personId",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const connection = await findConnectionOrThrow(idSchema.parse(req.params.id));
    if (connection.direction !== "HOST") {
      throw new AppError("NOT_FOUND", "Person wurde nicht gefunden.");
    }
    const person = await setGrants(connection.id, idSchema.parse(req.params.personId), peerGrantsInputSchema.parse(req.body));
    await audit(req, connection.id, `Freigaben für ${person.guestName} geändert (${person.inventories.length} Lager)`);
    sendData(res, person);
  })
);
