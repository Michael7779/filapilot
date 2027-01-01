import { Router } from "express";
import { z } from "zod";
import { bambuSyncDecisionsSchema } from "@filapilot/shared";
import { asyncHandler } from "../lib/asyncHandler.js";
import { AppError, sendData } from "../lib/apiResult.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { createBambuRateLimiter } from "../middleware/rateLimit.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import { deleteConnection, getConnectionInfo, getStoredToken } from "../services/bambuConnectionService.js";
import { createSession } from "../services/bambuImportSessions.js";
import { runCloudSync } from "../services/bambuSyncRunner.js";
import { reconnectCloudPrintersInBackground } from "../services/printerRuntime.js";
import { editableInventoryIds, requireInventoryRole } from "../services/inventoryAccess.js";
import { getInventoryRow } from "../services/inventoryService.js";

// Gemountet unter /api/inventories/:id/bambu-import (vor dem Import-Router, damit "/connection" nicht als Sitzungs-ID gilt)
export const bambuConnectionRouter = Router({ mergeParams: true });

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const inventoryParamSchema = z.object({ id: z.string().uuid() });
// Der Abgleich nutzt das gemerkte Token (kein Passwort-Raten moeglich), ist aber trotzdem begrenzt.
const syncRateLimiter = createBambuRateLimiter(process.env.NODE_ENV === "test" ? 10_000 : 30);

// Threat-Model: Ein Benutzer ohne Recht koennte die gemerkte Verbindung eines Lagers benutzen, trennen oder ein fremdes Konto
// verbinden; das gemerkte Token koennte ausgelesen werden (Antwort, Protokoll, Log, Datenbank-Dump); ein fehlerhafter oder leerer
// Abgleich koennte zu Unrecht viele Spulen archivieren. Serverseitig erzwungen: Status lesen VIEWER, Abgleich und Auswahl-Import
// EDITOR, Trennen (und Verbinden beim Anmelden) nur OWNER; ohne Zugriff 404; das Token wird verschluesselt gespeichert und nie
// zurueckgegeben, geloggt oder protokolliert; bei Ablauf (401 der Cloud) wird es geloescht, nur der Hinweis 'abgelaufen' bleibt; nicht entschluesselbar = nicht
// verbunden; Verbindung gehoert zu genau einem Lager und wird mit ihm geloescht; Archivieren nur bei vollstaendiger, nicht leerer
// und nicht verdaechtig lueckenhafter Liste. Negativ-Tests: kein Cookie 401, Fremder 404, Betrachter/Bearbeiter beim Trennen 403,
// Betrachter beim Abgleich 403, Token nie in Antworten/Protokoll, abgelaufenes Token wird geloescht, leere Liste archiviert nichts.

// SCOPE: user
bambuConnectionRouter.get(
  "/connection",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { id } = inventoryParamSchema.parse(req.params);
    await requireInventoryRole(getAuthenticatedUser(req), id, "VIEWER");
    sendData(res, await getConnectionInfo(id));
  })
);

// SCOPE: user
bambuConnectionRouter.delete(
  "/connection",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { id } = inventoryParamSchema.parse(req.params);
    await requireInventoryRole(getAuthenticatedUser(req), id, "OWNER");
    const removed = await deleteConnection(id);
    if (removed) {
      reconnectCloudPrintersInBackground(id);
      const inventory = await getInventoryRow(id);
      await recordAudit({
        actor: actorFromRequest(req),
        action: "EVENT",
        area: "INVENTORY",
        entityId: id,
        inventory,
        description: `${inventory.name}: Bambu-Verbindung getrennt`
      });
    }
    sendData(res, { removed });
  })
);

// Import mit Auswahl ueber die gemerkte Verbindung: legt eine Sitzung mit dem gemerkten Token an (ohne erneutes Anmelden).
// SCOPE: user
bambuConnectionRouter.post(
  "/from-connection",
  syncRateLimiter,
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { id } = inventoryParamSchema.parse(req.params);
    const user = getAuthenticatedUser(req);
    await requireInventoryRole(user, id, "EDITOR");
    const stored = await getStoredToken(id);
    if (!stored) {
      throw new AppError("VALIDATION_ERROR", "Für dieses Lager ist keine Bambu-Verbindung gemerkt.");
    }
    const session = createSession({ userId: user.id, inventoryId: id, region: stored.region, token: stored.token });
    sendData(res, { status: "ok", sessionId: session.id });
  })
);

// Gleicht das Lager ohne Auswahl mit der Cloud ab. Der Body ist optional: "decisions" beantwortet die Rueckfragen des vorherigen
// Laufs (Cloud-ID -> ungeoeffnete Spule verknuepfen oder null = als neue Spule anlegen).
// Threat-Model Rueckfrage: Ein Bearbeiter koennte eine Spule eines FREMDEN Lagers (oder eine schon geoeffnete/verknuepfte) als Ziel
// angeben und so fremde Daten veraendern; ein Betrachter oder Fremder koennte antworten. Serverseitig erzwungen: EDITOR im Lager (sonst
// 403/404), Ziel wird in der Transaktion erneut geprueft (gleiches Lager, ungeoeffnet, nicht verknuepft) - sonst wird neu angelegt und
// die fremde Spule bleibt unberuehrt; unbekannte Cloud-IDs werden ignoriert; Body per Zod (UUID, max. 200 Eintraege). Bei geteilten
// Druckern (ab 0.81.0) darf Ziel oder neue Spule in einem mitnutzenden Lager liegen - nur wenn der Benutzer dort bearbeiten darf
// (sonst nicht angeboten, als Ziel-Lager 404).
// Negativ-Tests: Betrachter 403, Fremder 404, Spule eines anderen Lagers als Ziel bleibt unveraendert, ungueltiger Body 400.
// SCOPE: user
bambuConnectionRouter.post(
  "/sync",
  syncRateLimiter,
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { id } = inventoryParamSchema.parse(req.params);
    const user = getAuthenticatedUser(req);
    await requireInventoryRole(user, id, "EDITOR");
    const { decisions, targets } = bambuSyncDecisionsSchema.parse(req.body ?? {});
    const editableIds = await editableInventoryIds(user);
    sendData(res, await runCloudSync(id, actorFromRequest(req), false, decisions, { editableIds, targets }));
  })
);
