import { Router, type Request } from "express";
import { z } from "zod";
import { printerCameraInputSchema } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { printerSnapshot } from "../lib/auditSnapshots.js";
import { revealAccessCode, protectAccessCode } from "../lib/printerSecret.js";
import { findPrinterOrThrow, PRINTER_INCLUDE } from "../lib/findPrinter.js";
import { toPublicPrinter } from "../lib/mappers.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest, recordUpdate } from "../services/auditService.js";
import { CameraError, closeCamera, getCameraFrame, type CameraFailure, type CameraTarget } from "../services/bambuCamera.js";
import { requireAccessToObjectInventory } from "../services/inventoryAccess.js";
import { requirePrinterRole } from "../services/printerSharing.js";

export const printerCameraRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const idParamSchema = z.string().uuid();

const FAILURE_MESSAGES: Record<CameraFailure, string> = {
  unreachable: "Der Drucker nimmt keine Kameraverbindung an. Adresse prüfen; der Server muss im selben Netz wie der Drucker sein.",
  rejected: "Der Drucker hat die Verbindung beendet: Access Code falsch, oder der Drucker gibt die Kamera so nicht frei.",
  noImage: "Der Drucker sendet gerade kein Bild.",
  format: "Der Drucker antwortet in einem unbekannten Format."
};

type PrinterRow = Awaited<ReturnType<typeof findPrinterOrThrow>>;

// Lokale Drucker bringen Adresse und Access Code mit, Cloud-Drucker haben dafuer eigene Angaben.
function cameraTarget(printer: PrinterRow): CameraTarget {
  const local = printer.connectionMode === "LOCAL";
  const host = local ? printer.ipAddress : printer.cameraIpAddress;
  const accessCode = revealAccessCode(local ? printer.accessCode : printer.cameraAccessCode);
  if (!host || !accessCode) {
    throw new AppError("NOT_FOUND", "Für diesen Drucker ist keine Kamera eingerichtet.");
  }
  return { printerId: printer.id, host, accessCode };
}

async function accessiblePrinter(req: Request, role: "VIEWER" | "OWNER"): Promise<PrinterRow> {
  const printer = await findPrinterOrThrow(idParamSchema.parse(req.params.id));
  const user = getAuthenticatedUser(req);
  // Das Bild duerfen auch mitnutzende Lager sehen, einrichten nur der Besitzer im Lager des Druckers.
  await (role === "VIEWER" ? requirePrinterRole(user, printer, role) : requireAccessToObjectInventory(user, printer.inventoryId, role));
  return printer;
}

async function saveCamera(req: Request, before: PrinterRow, cameraIpAddress: string | null, cameraAccessCode: string | null): Promise<PrinterRow> {
  const updated = await prisma.printer.update({
    where: { id: before.id },
    data: { cameraIpAddress, cameraAccessCode: protectAccessCode(cameraAccessCode) },
    include: PRINTER_INCLUDE
  });
  closeCamera(before.id);
  // Der Access Code ist ein Geheimnis: nie im Protokoll, nur dass er geaendert wurde.
  const codeChanged = cameraAccessCode !== revealAccessCode(before.cameraAccessCode);
  await recordUpdate({
    actor: actorFromRequest(req),
    area: "PRINTER",
    entityId: before.id,
    inventory: updated.inventory ? { id: updated.inventory.id, name: updated.inventory.name } : null,
    description: updated.name,
    before: printerSnapshot(before),
    after: { ...printerSnapshot(updated), ...(codeChanged ? { cameraAccessCodeChanged: true } : {}) }
  });
  return updated;
}

// Threat-Model: Das Kamerabild zeigt das Zuhause des Betreibers, der Access Code ist das Passwort des Druckers, und der
// Server baut zur angegebenen Adresse eine Verbindung auf. Serverseitig erzwungen: Bild nur ab VIEWER im Lager des
// Druckers oder einem mitnutzenden, Einrichten und Entfernen nur OWNER (ohne Zugriff 404); als Adresse nur IPv4 aus dem Heimnetz, Port fest 6000;
// der Access Code verlaesst den Server nie und steht weder im Aenderungsprotokoll noch im Log.
// Negativ-Tests: tests/security/printerCamera.test.ts.
// SCOPE: user
printerCameraRouter.get(
  "/:id/camera/frame",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const target = cameraTarget(await accessiblePrinter(req, "VIEWER"));
    const frame = await getCameraFrame(target).catch((err: unknown) => {
      if (err instanceof CameraError) {
        throw new AppError("CONFLICT", FAILURE_MESSAGES[err.kind]);
      }
      throw err;
    });
    res.set("Content-Type", "image/jpeg").set("Cache-Control", "no-store").send(frame);
  })
);

// SCOPE: user
printerCameraRouter.put(
  "/:id/camera",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const printer = await accessiblePrinter(req, "OWNER");
    const input = printerCameraInputSchema.parse(req.body);
    if (printer.connectionMode !== "CLOUD") {
      throw new AppError("VALIDATION_ERROR", "Bei lokal verbundenen Druckern gelten IP-Adresse und Access Code der Verbindung.");
    }
    const accessCode = input.accessCode ?? revealAccessCode(printer.cameraAccessCode);
    if (!accessCode) {
      throw new AppError("VALIDATION_ERROR", "Bitte den Access Code des Druckers angeben.");
    }
    sendData(res, toPublicPrinter(await saveCamera(req, printer, input.ipAddress, accessCode)));
  })
);

// SCOPE: user
printerCameraRouter.delete(
  "/:id/camera",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const printer = await accessiblePrinter(req, "OWNER");
    sendData(res, toPublicPrinter(await saveCamera(req, printer, null, null)));
  })
);
