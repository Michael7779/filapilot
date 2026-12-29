import { EXTERNAL_AMS_SLOT_INDEX, type AmsSlotStatus, type AmsSlotView } from "@filapilot/shared";
import type { User } from "@prisma/client";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";
import { requireInventoryRole } from "./inventoryAccess.js";
import { inventoriesOfPrinter, type SharedPrinter } from "./printerSharing.js";
import { assertNotInTransfer } from "./transferLock.js";

function spoolLabel(spool: { colorName: string; material: { name: string } }): string {
  return `${spool.material.name} ${spool.colorName}`;
}

function slotOrder(slotIndex: number): number {
  return slotIndex === EXTERNAL_AMS_SLOT_INDEX ? 999 : slotIndex;
}

// Verbindet die Zuordnungen (welche Spule liegt in welchem Slot) mit dem, was der Drucker gerade meldet.
// Ein Slot ohne Live-Meldung (Drucker offline) erscheint trotzdem, wenn er zugeordnet ist.
export async function listAmsSlots(printerId: string, liveSlots: readonly AmsSlotStatus[]): Promise<AmsSlotView[]> {
  const assignments = await prisma.amsSlotAssignment.findMany({
    where: { printerId },
    include: { spool: { include: { material: true, inventory: { select: { name: true } } } } }
  });
  const bySlot = new Map(assignments.map((assignment) => [assignment.slotIndex, assignment]));
  const slotIndexes = new Set([...bySlot.keys(), ...liveSlots.map((slot) => slot.slotIndex)]);

  return [...slotIndexes]
    .sort((a, b) => slotOrder(a) - slotOrder(b))
    .map((slotIndex) => {
      const live = liveSlots.find((slot) => slot.slotIndex === slotIndex) ?? null;
      const assignment = bySlot.get(slotIndex) ?? null;
      return {
        slotIndex,
        reportedMaterial: live?.reportedMaterial ?? null,
        reportedColorHex: live?.reportedColorHex ?? null,
        remainingPercent: live?.remainingPercent ?? null,
        spoolId: assignment?.spoolId ?? null,
        spoolLabel: assignment?.spool ? spoolLabel(assignment.spool) : null,
        ...(assignment?.spool ? { inventoryId: assignment.spool.inventoryId, inventoryName: assignment.spool.inventory.name } : {}),
        ...(assignment?.spoolId && assignment.autoAssigned ? { auto: true } : {})
      };
    });
}

// Ein Fach leeren darf nur, wer die Spule darin auch bearbeiten darf (bei geteilten Druckern kann sie aus einem anderen Lager
// kommen). Eine Spule aus einem Lager, das den Drucker nicht (mehr) nutzt, darf jeder Bearbeiter des Druckers herausnehmen.
async function clearSlot(user: Pick<User, "id" | "role">, printerId: string, inventories: string[], slotIndex: number): Promise<void> {
  const current = await prisma.amsSlotAssignment.findUnique({
    where: { printerId_slotIndex: { printerId, slotIndex } },
    select: { spool: { select: { inventoryId: true } } }
  });
  if (current?.spool && inventories.includes(current.spool.inventoryId)) {
    await requireInventoryRole(user, current.spool.inventoryId, "EDITOR");
  }
  await prisma.amsSlotAssignment.deleteMany({ where: { printerId, slotIndex } });
}

// Ordnet eine Spule einem Slot zu (oder loest die Zuordnung mit spoolId=null). Die Spule muss aus dem Lager des Druckers oder einem
// mitnutzenden stammen und der Benutzer dort bearbeiten duerfen - sonst koennte eine fremde Spule Verbrauch gebucht bekommen.
// Liegt im Fach noch eine Spule eines anderen Lagers, ersetzt die eigene sie (im Fach steckt immer nur eine Rolle).
export async function assignAmsSlot(
  user: Pick<User, "id" | "role">,
  printer: SharedPrinter & { id: string },
  slotIndex: number,
  spoolId: string | null
): Promise<void> {
  const printerId = printer.id;
  const inventories = inventoriesOfPrinter(printer);
  if (spoolId === null) {
    await clearSlot(user, printerId, inventories, slotIndex);
    return;
  }
  const spool = await prisma.spool.findUnique({ where: { id: spoolId }, select: { inventoryId: true, archivedAt: true, transferId: true, archiveReason: true } });
  if (!spool) {
    throw new AppError("VALIDATION_ERROR", "Spule wurde nicht gefunden.");
  }
  if (!inventories.includes(spool.inventoryId)) {
    throw new AppError("VALIDATION_ERROR", "Die Spule muss aus einem Lager stammen, das diesen Drucker nutzt.");
  }
  await requireInventoryRole(user, spool.inventoryId, "EDITOR");
  assertNotInTransfer(spool);
  if (spool.archivedAt) {
    throw new AppError("VALIDATION_ERROR", "Eine archivierte Spule kann keinem Slot zugeordnet werden.");
  }
  // Dieselbe Spule kann nur an einem Ort liegen: eine automatische Zuordnung anderswo ist damit ueberholt.
  await prisma.amsSlotAssignment.deleteMany({ where: { spoolId, autoAssigned: true, NOT: { printerId, slotIndex } } });
  await prisma.amsSlotAssignment.upsert({
    where: { printerId_slotIndex: { printerId, slotIndex } },
    create: { printerId, slotIndex, spoolId, assignedAt: new Date() },
    update: { spoolId, autoAssigned: false, baselineRemainPercent: null, baselineRemainingG: null, assignedAt: new Date() }
  });
  // Eine Spule, die im AMS liegt, ist damit nachweislich in Benutzung - auch ohne bisherige Gewichtsaenderung.
  await prisma.spool.updateMany({ where: { id: spoolId, openedAt: null }, data: { openedAt: new Date() } });
}
