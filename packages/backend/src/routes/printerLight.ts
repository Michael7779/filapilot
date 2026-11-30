import { Router } from "express";
import { z } from "zod";
import { printerLightInputSchema } from "@filapilot/shared";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { findPrinterOrThrow } from "../lib/findPrinter.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import { chamberLightCommand } from "../services/bambuCommands.js";
import { requireAccessToObjectInventory } from "../services/inventoryAccess.js";
import { sendPrinterCommand } from "../services/printerRuntime.js";

export const printerLightRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const idParamSchema = z.string().uuid();

// Threat-Model: Der Aufruf schaltet etwas an einem echten Geraet - Fremde oder Betrachter koennten schalten oder eigene
// Befehle an den Drucker einschleusen. Serverseitig erzwungen: EDITOR im Lager des Druckers (ohne Zugriff 404); der Client
// schickt nur an/aus (keine weiteren Felder), den Befehl baut allein der Server, und er kann nur das Kammerlicht
// schalten; jedes Schalten steht im Aenderungsprotokoll. Negativ-Tests: tests/security/printerLight.test.ts.
// SCOPE: user
printerLightRouter.post(
  "/:id/light",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const printer = await findPrinterOrThrow(idParamSchema.parse(req.params.id));
    await requireAccessToObjectInventory(getAuthenticatedUser(req), printer.inventoryId, "EDITOR");
    const { on } = printerLightInputSchema.parse(req.body);
    if (!sendPrinterCommand(printer.id, chamberLightCommand(on))) {
      throw new AppError("CONFLICT", "Der Drucker ist nicht verbunden.");
    }
    await recordAudit({
      actor: actorFromRequest(req),
      action: "EVENT",
      area: "PRINTER",
      entityId: printer.id,
      inventory: printer.inventory ? { id: printer.inventory.id, name: printer.inventory.name } : null,
      description: `${printer.name}: Kammerlicht ${on ? "eingeschaltet" : "ausgeschaltet"}`
    });
    sendData(res, { sent: true });
  })
);
