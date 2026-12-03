import { Router } from "express";
import { z } from "zod";
import { cleanupInputSchema } from "@filapilot/shared";
import { sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest } from "../services/auditService.js";
import { requireInventoryRole } from "../services/inventoryAccess.js";
import { cleanupOverview, mergeSpools } from "../services/spoolCleanupService.js";

// Gemountet unter /api/inventories/:id/cleanup ("Bestand aufraeumen").
export const spoolCleanupRouter = Router({ mergeParams: true });

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const inventoryParamSchema = z.object({ id: z.string().uuid() });

// Threat-Model: Ein Fremder oder Betrachter koennte Spulen zusammenfuehren und damit loeschen, oder ein Bearbeiter koennte Spulen
// eines FREMDEN Lagers (oder unpassende: geoeffnet, anderes Material) angeben und so fremde Daten veraendern oder vernichten.
// Serverseitig erzwungen: EDITOR im Lager (sonst 403/404); beide Spulen werden in der Transaktion erneut geprueft (selbes Lager,
// Cloud-Spule aktiv, Ziel ungeoeffnet und unverknuepft, gleicher Hersteller und Material), jede Spule nur einmal, sonst 409/400 und
// nichts wird geaendert. Negativ-Tests: anonym 401, Fremder 404, Betrachter 403, fremde/geoeffnete/unpassende Spule 409, doppelte
// Angabe und ungueltiger Body 400 - jeweils ohne Aenderung (tests/security/spoolCleanup.test.ts).

// SCOPE: user
spoolCleanupRouter.get(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { id } = inventoryParamSchema.parse(req.params);
    await requireInventoryRole(getAuthenticatedUser(req), id, "EDITOR");
    sendData(res, await cleanupOverview(id));
  })
);

// SCOPE: user
spoolCleanupRouter.post(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { id } = inventoryParamSchema.parse(req.params);
    await requireInventoryRole(getAuthenticatedUser(req), id, "EDITOR");
    const input = cleanupInputSchema.parse(req.body);
    sendData(res, { merged: await mergeSpools(id, input, actorFromRequest(req)) });
  })
);
