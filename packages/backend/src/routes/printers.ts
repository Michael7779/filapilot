import { isRecordNotFound, isUniqueViolation } from "../lib/prismaErrors.js";
import { protectAccessCode, revealAccessCode } from "../lib/printerSecret.js";
import { Router } from "express";
import { z } from "zod";
import {
  createPrinterInputSchema,
  printerConnectionProblem,
  updatePrinterInputSchema,
  type UpdatePrinterInput
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { printerSnapshot } from "../lib/auditSnapshots.js";
import { actorFromRequest, recordAudit, recordUpdate } from "../services/auditService.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { toPublicPrinter } from "../lib/mappers.js";
import { printerStatusFor, printersFor } from "../services/guestView.js";
import { findPrinterOrThrow, PRINTER_INCLUDE } from "../lib/findPrinter.js";
import { omitUndefined } from "../lib/omitUndefined.js";
import {
  connectPrinter,
  disconnectPrinter,
  getLatestStatus,
  setSharedInventories,
  whenPrinterConnectStarted
} from "../services/printerRuntime.js";
import { refreshSocketAccess } from "../socket.js";
import {
  accessibleInventoryIds,
  findInventoryRole,
  requireAccessToObjectInventory,
  requireInventoryRole
} from "../services/inventoryAccess.js";
import { printersOfInventories, requirePrinterRole } from "../services/printerSharing.js";

export const printersRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const CONNECT_START_WAIT_MS = 3000;
const idParamSchema = z.string().uuid();
const listQuerySchema = z.object({ inventoryId: z.union([z.literal("all"), z.string().uuid()]) });

// Beim Verschieben in ein anderes Lager werden die AMS-Zuordnungen im selben Schritt geleert: sie verweisen auf Spulen des alten
// Lagers (die Pruefung "Spule im Lager des Druckers" wuerde sonst bei der Verbrauchserfassung ins Leere laufen). Auch das Teilen
// endet: es wurde fuer das bisherige Lager entschieden.
async function updatePrinterRow(
  id: string,
  input: UpdatePrinterInput,
  moveToInventoryId: string | null,
  restartHistory: boolean
) {
  // Frueheres aus der Druckhistorie gehoert zum bisherigen Lager/Geraet und wird nicht mehr uebernommen.
  const data = { ...omitUndefined(input), ...(restartHistory ? { historyFrom: new Date() } : {}) };
  if (moveToInventoryId === null) {
    return prisma.printer.update({ where: { id }, data, include: PRINTER_INCLUDE });
  }
  return prisma.$transaction(async (tx) => {
    const target = await tx.inventory.findUnique({
      where: { id: moveToInventoryId },
      select: { id: true }
    });
    if (!target) {
      throw new AppError("NOT_FOUND", "Lager wurde nicht gefunden.");
    }
    await tx.amsSlotAssignment.deleteMany({ where: { printerId: id } });
    await tx.printerShare.deleteMany({ where: { printerId: id } });
    return tx.printer.update({ where: { id }, data, include: PRINTER_INCLUDE });
  });
}

interface ConnectionFields {
  connectionMode: "LOCAL" | "CLOUD";
  ipAddress: string | null;
  accessCode: string | null;
}

// Fuehrt die Verbindungsfelder einer Aenderung mit dem bisherigen Stand zusammen und prueft sie wie beim Anlegen: LOCAL braucht IP und
// Access-Code, CLOUD hat keins von beidem (beim Wechsel nach CLOUD werden alte Werte geleert; neu mitgeschickte sind ein Fehler).
function resolveConnectionFields(
  before: ConnectionFields,
  input: { connectionMode?: "LOCAL" | "CLOUD" | undefined; ipAddress?: string | null | undefined; accessCode?: string | null | undefined }
): ConnectionFields {
  const connectionMode = input.connectionMode ?? before.connectionMode;
  if (connectionMode === "CLOUD") {
    if (printerConnectionProblem("CLOUD", input.ipAddress, input.accessCode)) {
      throw new AppError("VALIDATION_ERROR", "Bei der Verbindung über die Bambu Cloud gibt es keine IP-Adresse und keinen Access-Code.");
    }
    return { connectionMode, ipAddress: null, accessCode: null };
  }
  const ipAddress = input.ipAddress ?? before.ipAddress;
  const accessCode = input.accessCode ?? before.accessCode;
  if (printerConnectionProblem("LOCAL", ipAddress, accessCode)) {
    throw new AppError("VALIDATION_ERROR", "Für die lokale Verbindung sind IP-Adresse und Access-Code nötig.");
  }
  return { connectionMode, ipAddress, accessCode };
}

// Wer das Lager sehen darf, in dem es den Drucker schon gibt, erfaehrt seinen Namen und den Weg (Teilen statt neu anlegen).
async function duplicateMessage(user: { id: string; role: "ADMIN" | "USER" }, serialNumber: string): Promise<string> {
  const existing = await prisma.printer.findUnique({ where: { serialNumber }, select: { inventoryId: true, inventory: { select: { name: true } } } });
  if (existing && (await findInventoryRole(user, existing.inventoryId))) {
    return `Diesen Drucker gibt es schon im Lager „${existing.inventory.name}“. Teile ihn dort über „Mit Lager teilen“.`;
  }
  return "Ein Drucker mit dieser Seriennummer existiert bereits.";
}

function inventoryOf(printer: {
  inventory: { id: string; name: string } | null;
}): { id: string; name: string } | null {
  return printer.inventory ? { id: printer.inventory.id, name: printer.inventory.name } : null;
}

// Threat-Model: Der Access-Code ist das Passwort des Druckers, und der Server baut zu der angegebenen Adresse eine
// Verbindung auf - ein Benutzer ohne Recht koennte Drucker fremder Lager sehen, anlegen, aendern oder loeschen und so
// Netzwerkzugriff auf fremde Hardware bekommen. Serverseitig erzwungen: Lesen (Liste, Status) braucht die Rolle VIEWER im
// Lager des Druckers, Anlegen/Aendern/Loeschen die Rolle OWNER (Admins gelten ueberall als OWNER); ohne Zugriff 404; ein
// Drucker wird nur verschoben, wenn der Nutzer im alten UND im neuen Lager OWNER ist (ein Ziel ohne Zugriff bleibt unsichtbar,
// ein nicht existierendes Ziel ergibt 404); beim Verschieben werden die AMS-Zuordnungen geleert, weil sie Spulen des alten Lagers
// meinen; der accessCode verlaesst den Server nie. Verbindung ueber die Bambu Cloud (CLOUD): der Server nutzt dabei nur die
// Bambu-Verbindung des Lagers, in dem der Drucker liegt (nie die eines anderen Lagers), und der MQTT-Broker ist fest je Region -
// weder Adresse noch Token kommen vom Client; die Seriennummer darf nur Geraete des verbundenen Kontos abonnieren (Broker-Regel).
// Negativ-Tests dazu: Cloud-Drucker ohne Zugriff -> 404/403, IP/Access-Code bei CLOUD -> 400, LOCAL ohne beides -> 400, Token nie in
// Antwort oder Protokoll (tests/security/printerCloudMode.test.ts).
// Geteilte Drucker (ab 0.81.0): Liste, Status und Faecher auch fuer mitnutzende Lager (tests/security/printerShare.test.ts).
// Negativ-Tests: kein Cookie -> 401, Fremder -> 404, Betrachter/Bearbeiter beim Schreiben -> 403, accessCode nie in einer Antwort,
// Verschieben ohne Besitzer-Recht im Ziel -> 403/404 (tests/security/printerMove.test.ts).
// SCOPE: user
printersRouter.get(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { inventoryId } = listQuerySchema.parse(req.query);
    const user = getAuthenticatedUser(req);
    let scope: string[];
    if (inventoryId === "all") {
      scope = await accessibleInventoryIds(user);
    } else {
      await requireInventoryRole(user, inventoryId, "VIEWER");
      scope = [inventoryId];
    }
    const printers = await prisma.printer.findMany({ where: printersOfInventories(scope), include: PRINTER_INCLUDE, orderBy: { name: "asc" } });
    sendData(res, await printersFor(user, printers.map((printer) => toPublicPrinter(printer)), req.peer?.camera === true));
  })
);

// SCOPE: user
printersRouter.get(
  "/:id/status",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const printer = await findPrinterOrThrow(id);
    await requirePrinterRole(getAuthenticatedUser(req), printer, "VIEWER");
    sendData(res, await printerStatusFor(getAuthenticatedUser(req), getLatestStatus(id)));
  })
);

// SCOPE: user
printersRouter.post(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = createPrinterInputSchema.parse(req.body);
    await requireInventoryRole(getAuthenticatedUser(req), input.inventoryId, "OWNER");
    const created = await prisma.printer
      .create({ data: { ...input, accessCode: protectAccessCode(input.accessCode ?? null) }, include: PRINTER_INCLUDE })
      .catch(async (err: unknown) => {
        if (isUniqueViolation(err)) {
          throw new AppError("CONFLICT", await duplicateMessage(getAuthenticatedUser(req), input.serialNumber));
        }
        throw err;
      });
    connectPrinter(created);
    // Kurz abwarten, damit die Oberflaeche direkt nach dem Anlegen schon den Grund zeigen kann (z.B. keine Bambu-Verbindung im Lager).
    await whenPrinterConnectStarted(created.id, CONNECT_START_WAIT_MS);
    await recordAudit({
      actor: actorFromRequest(req),
      action: "CREATE",
      area: "PRINTER",
      entityId: created.id,
      inventory: inventoryOf(created),
      description: created.name,
      after: printerSnapshot(created)
    });
    sendData(res, toPublicPrinter(created), 201);
  })
);

// SCOPE: user
printersRouter.patch(
  "/:id",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const input = updatePrinterInputSchema.parse(req.body);
    const before = await findPrinterOrThrow(id);
    const user = getAuthenticatedUser(req);
    await requireAccessToObjectInventory(user, before.inventoryId, "OWNER");
    const storedCode = revealAccessCode(before.accessCode);
    const connection = resolveConnectionFields({ ...before, accessCode: storedCode }, input);
    const targetInventoryId = input.inventoryId;
    const moving = targetInventoryId !== undefined && targetInventoryId !== before.inventoryId;
    if (moving) {
      await requireInventoryRole(user, targetInventoryId, "OWNER");
    }
    const restartHistory =
      moving ||
      (input.connectionMode !== undefined && input.connectionMode !== before.connectionMode) ||
      (input.serialNumber !== undefined && input.serialNumber !== before.serialNumber);
    const target = moving ? targetInventoryId : null;
    const changes = { ...input, ...connection, accessCode: protectAccessCode(connection.accessCode) };
    const updated = await updatePrinterRow(id, changes, target, restartHistory).catch(
      (err: unknown) => {
        if (isRecordNotFound(err)) {
          throw new AppError("NOT_FOUND", "Drucker wurde nicht gefunden.");
        }
        throw err;
      }
    );
    if (moving) {
      setSharedInventories(id, []);
    }
    connectPrinter(updated);
    if (moving) {
      // Die Live-Status-Raeume haengen am Lager: Zuhoerer des alten Lagers verlieren den Drucker sofort.
      void refreshSocketAccess();
    }
    // Der Zugangscode ist ein Geheimnis: nie im Protokoll, nur dass er geaendert wurde.
    const accessCodeChanged = connection.accessCode !== storedCode;
    await recordUpdate({
      actor: actorFromRequest(req),
      area: "PRINTER",
      entityId: id,
      inventory: inventoryOf(updated),
      description: updated.name,
      before: printerSnapshot(before),
      after: { ...printerSnapshot(updated), ...(accessCodeChanged ? { accessCodeChanged: true } : {}) }
    });
    sendData(res, toPublicPrinter(updated));
  })
);

// SCOPE: user
printersRouter.delete(
  "/:id",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const before = await findPrinterOrThrow(id);
    await requireAccessToObjectInventory(getAuthenticatedUser(req), before.inventoryId, "OWNER");
    disconnectPrinter(id);
    await prisma.printer.delete({ where: { id } });
    await recordAudit({
      actor: actorFromRequest(req),
      action: "DELETE",
      area: "PRINTER",
      entityId: id,
      inventory: inventoryOf(before),
      description: before.name,
      before: printerSnapshot(before)
    });
    sendData(res, { deleted: true });
  })
);
