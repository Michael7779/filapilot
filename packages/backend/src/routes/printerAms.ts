import { Router } from "express";
import { z } from "zod";
import { assignAmsSlotInputSchema, isValidAmsSlotIndex } from "@filapilot/shared";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { findPrinterOrThrow } from "../lib/findPrinter.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import { assignAmsSlot, listAmsSlots } from "../services/amsSlotService.js";
import { amsSlotsFor, assertGuestMayUseSlot } from "../services/guestView.js";
import { getLatestStatus } from "../services/printerRuntime.js";
import { inventoriesOfPrinter, requirePrinterRole } from "../services/printerSharing.js";
import { broadcastAmsChanged } from "../socket.js";

export const printerAmsRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const idParamSchema = z.string().uuid();
const slotIndexParamSchema = z.coerce
  .number()
  .int()
  .refine(isValidAmsSlotIndex, "Ungültiger Slot");

// Threat-Model: Ein Benutzer ohne Zugriff aufs Lager des Druckers koennte fremde AMS-Slots einer fremden Spule
// zuordnen und so Verbrauch fremder Drucker gegen fremde Spulen buchen lassen. Serverseitig erzwungen: Lesen
// braucht VIEWER, Zuordnen EDITOR im Lager des Druckers oder einem mitnutzenden, und die Spule muss serverseitig geprueft aus
// einem dieser Lager stammen (sonst 400), in dem der Benutzer selbst bearbeiten darf (sonst 404/403) - ebenso die Spule, deren Fach
// er leert. Zuordnen ist Tagesgeschaeft (wie Spule bearbeiten), kein Besitzer-Vorgang.
// Negativ-Tests: kein Cookie 401, Fremder 404, Betrachter 403, Spule aus anderem Lager 400, ungueltiger Slot 400.
// SCOPE: user
printerAmsRouter.get(
  "/:id/ams-slots",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const printer = await findPrinterOrThrow(id);
    await requirePrinterRole(getAuthenticatedUser(req), printer, "VIEWER");
    sendData(res, await amsSlotsFor(getAuthenticatedUser(req), id, await listAmsSlots(id, getLatestStatus(id).amsSlots)));
  })
);

// SCOPE: user
printerAmsRouter.put(
  "/:id/ams-slots/:slotIndex",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const slotIndex = slotIndexParamSchema.parse(req.params.slotIndex);
    const input = assignAmsSlotInputSchema.parse(req.body);
    const printer = await findPrinterOrThrow(id);
    const user = getAuthenticatedUser(req);
    await requirePrinterRole(user, printer, "EDITOR");
    await assertGuestMayUseSlot(user, id, slotIndex);
    await assignAmsSlot(user, printer, slotIndex, input.spoolId);
    for (const inventoryId of inventoriesOfPrinter(printer)) {
      broadcastAmsChanged(inventoryId);
    }
    await recordAudit({
      actor: actorFromRequest(req),
      action: "EVENT",
      area: "PRINTER",
      entityId: id,
      inventory: { id: printer.inventory.id, name: printer.inventory.name },
      description: `${printer.name}: Slot ${slotIndex} ${input.spoolId ? "zugeordnet" : "geleert"}`
    });
    sendData(res, await amsSlotsFor(user, id, await listAmsSlots(id, getLatestStatus(id).amsSlots)));
  })
);
