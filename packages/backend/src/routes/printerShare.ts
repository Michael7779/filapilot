import { Router } from "express";
import { z } from "zod";
import { printerSharesInputSchema } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { findPrinterOrThrow } from "../lib/findPrinter.js";
import { toPublicPrinter } from "../lib/mappers.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import { requireAccessToObjectInventory, requireInventoryRole } from "../services/inventoryAccess.js";
import { setSharedInventories } from "../services/printerRuntime.js";
import { broadcastAmsChanged } from "../socket.js";

export const printerShareRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const idParamSchema = z.string().uuid();

// Setzt die mitnutzenden Lager. Wer ein Lager wieder herausnimmt, gibt auch dessen Faecher in diesem Drucker frei.
async function saveShares(printerId: string, added: string[], removed: string[]): Promise<void> {
  await prisma.$transaction([
    prisma.amsSlotAssignment.deleteMany({ where: { printerId, spool: { inventoryId: { in: removed } } } }),
    prisma.printerShare.deleteMany({ where: { printerId, inventoryId: { in: removed } } }),
    prisma.printerShare.createMany({ data: added.map((inventoryId) => ({ printerId, inventoryId })), skipDuplicates: true })
  ]);
}

async function inventoryNames(ids: string[]): Promise<string> {
  const rows = await prisma.inventory.findMany({ where: { id: { in: ids } }, select: { name: true }, orderBy: { name: "asc" } });
  return rows.map((row) => row.name).join(", ");
}

async function describeChange(added: string[], removed: string[]): Promise<string> {
  const parts = [
    ...(added.length > 0 ? [`geteilt mit ${await inventoryNames(added)}`] : []),
    ...(removed.length > 0 ? [`Teilen beendet mit ${await inventoryNames(removed)}`] : [])
  ];
  return parts.join(", ");
}

// Threat-Model: Wer teilt, gibt einem anderen Lager Status, Kamera, AMS und Licht eines echten Geraets; ein Benutzer koennte so
// fremde Drucker in sein Lager holen oder sein Drucker-Recht an fremde Lager weitergeben. Serverseitig erzwungen: nur OWNER im Lager
// des Druckers (ohne Zugriff 404, sonst 403), neu hinzugefuegte Lager nur mit OWNER auch dort (ohne Zugriff 404), das eigene Lager
// ist kein Ziel, Eingabe per Zod (strikt, UUIDs, begrenzt). Verbindung, Zugangscode und Loeschen bleiben beim Lager des Druckers.
// Negativ-Tests: tests/security/printerShare.test.ts.
// SCOPE: user
printerShareRouter.put(
  "/:id/shares",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const user = getAuthenticatedUser(req);
    const printer = await findPrinterOrThrow(id);
    await requireAccessToObjectInventory(user, printer.inventoryId, "OWNER");
    const wanted = [...new Set(printerSharesInputSchema.parse(req.body).inventoryIds)];
    if (wanted.includes(printer.inventoryId)) {
      throw new AppError("VALIDATION_ERROR", "Der Drucker gehört schon zu diesem Lager.");
    }
    const current = printer.shares.map((share) => share.inventoryId);
    const added = wanted.filter((inventoryId) => !current.includes(inventoryId));
    const removed = current.filter((inventoryId) => !wanted.includes(inventoryId));
    for (const inventoryId of added) {
      await requireInventoryRole(user, inventoryId, "OWNER");
    }
    if (added.length + removed.length > 0) {
      await saveShares(id, added, removed);
      setSharedInventories(id, wanted);
      for (const inventoryId of [printer.inventoryId, ...wanted, ...removed]) {
        broadcastAmsChanged(inventoryId);
      }
      await recordAudit({
        actor: actorFromRequest(req),
        action: "EVENT",
        area: "PRINTER",
        entityId: id,
        inventory: { id: printer.inventory.id, name: printer.inventory.name },
        description: `${printer.name}: ${await describeChange(added, removed)}`
      });
    }
    sendData(res, toPublicPrinter(await findPrinterOrThrow(id)));
  })
);
