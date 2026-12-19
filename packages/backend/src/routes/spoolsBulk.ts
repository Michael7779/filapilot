import { Router } from "express";
import { bulkCreateSpoolsInputSchema, bulkEditSpoolsInputSchema, moveSelectedSpoolsInputSchema } from "@filapilot/shared";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest } from "../services/auditService.js";
import { requireInventoryRole } from "../services/inventoryAccess.js";
import { bulkEditSpools } from "../services/spoolBulkEditService.js";
import { createSpoolsBulk } from "../services/spoolBulkService.js";
import { moveSelectedSpools } from "../services/spoolMoveService.js";

// Gemountet unter /api/spools (wie spoolWeigh.ts) - definiert selbst den vollen Unterpfad.
export const spoolsBulkRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;

// Mehrere neue Spulen auf einmal ("Mehrere Spulen"-Dialog).
// Threat-Model: Ein anonymer Request, ein Nutzer ohne Mitgliedschaft oder ein Betrachter koennte Spulen in ein
// fremdes Lager schreiben; ein Nutzer koennte mit einer riesigen Anfrage die Datenbank fluten oder mit einer
// unpassenden Material/Hersteller-Kombination Unsinn anlegen. Serverseitig erzwungen: requireAuth +
// requirePasswordAlreadyChanged, die Rolle EDITOR im Ziel-Lager wird aus der Datenbank berechnet (Fremder -> 404,
// Betrachter -> 403), Zod mit harten Obergrenzen (max. 100 Eintraege, 200 Spulen, je Eintrag max. 50), Material und
// Hersteller werden vorab geprueft, die Anlage laeuft in einer Transaktion (alles oder nichts).
// Negativ-Tests: kein Cookie -> 401, mustChangePassword -> 403, Fremder -> 404, Betrachter -> 403, zu viele Spulen -> 400,
// falsche Material/Hersteller-Kombination -> 400 ohne angelegte Spule (tests/security/spoolsBulk.test.ts).
// SCOPE: user
spoolsBulkRouter.post(
  "/bulk",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = bulkCreateSpoolsInputSchema.parse(req.body);
    await requireInventoryRole(getAuthenticatedUser(req), input.inventoryId, "EDITOR");
    const { ids } = await createSpoolsBulk(input, actorFromRequest(req));
    sendData(res, { created: ids.length, ids }, 201);
  })
);

// Massenaenderung: Kaufpreis, Lagerort, Leergewicht in mehreren ausgewaehlten Spulen setzen.
// Threat-Model: Ein anonymer Request, ein Nutzer ohne Mitgliedschaft oder ein Betrachter koennte Angaben in fremden Spulen
// massenhaft aendern, auch indem er fremde Spulen-IDs unter ein eigenes Lager mischt. Serverseitig erzwungen: requireAuth +
// requirePasswordAlreadyChanged, Rolle EDITOR im Lager aus der Datenbank, jede Spule muss zu genau diesem Lager gehoeren (sonst
// 404 und nichts geaendert), Zod mit Obergrenzen (1-500 Spulen, nur die drei Felder), Aenderung in einer Transaktion. Ist das
// Leergewicht fuer das Lager ausgeschaltet, wird eine Anfrage mit Leergewicht ganz abgelehnt (400).
// Negativ-Tests: 401, Fremder 404, Betrachter 403, fremde Spule 404, ungueltige Eingaben 400 (tests/security/spoolBulkEdit.test.ts).
// SCOPE: user
spoolsBulkRouter.patch(
  "/bulk",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = bulkEditSpoolsInputSchema.parse(req.body);
    await requireInventoryRole(getAuthenticatedUser(req), input.inventoryId, "EDITOR");
    sendData(res, { updated: await bulkEditSpools(input, actorFromRequest(req)) });
  })
);

// Ausgewaehlte Spulen in ein anderes Lager verschieben.
// Threat-Model: Ein anonymer Request, ein Betrachter oder ein Fremder koennte Spulen aus einem Lager wegnehmen oder in ein
// fremdes schieben, auch indem er fremde Spulen-IDs unter ein eigenes Lager mischt. Serverseitig erzwungen: requireAuth +
// requirePasswordAlreadyChanged, Rolle EDITOR im Quell- UND im Ziel-Lager aus der Datenbank (ohne Zugriff 404), jede Spule muss
// zum Quell-Lager gehoeren (sonst 404 und nichts verschoben), Zod mit Obergrenze, alles in einer Transaktion.
// Negativ-Tests: tests/security/spoolMoveSelected.test.ts.
// SCOPE: user
spoolsBulkRouter.post(
  "/move",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = moveSelectedSpoolsInputSchema.parse(req.body);
    const user = getAuthenticatedUser(req);
    await requireInventoryRole(user, input.inventoryId, "EDITOR");
    await requireInventoryRole(user, input.targetInventoryId, "EDITOR");
    sendData(res, { moved: await moveSelectedSpools(input, actorFromRequest(req)) });
  })
);
