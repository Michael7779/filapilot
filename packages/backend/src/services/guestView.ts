import type { User } from "@prisma/client";
import type { AmsSlotView, PrinterLiveStatus, PrinterPublic } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { accessibleInventoryIds } from "./inventoryAccess.js";

// Was Gaeste verbundener Installationen weniger sehen als eigene Konten: keine Adressen oder Seriennummern von Druckern und nichts aus
// Lagern, die ihnen nicht freigegeben sind (bei geteilten Druckern sehen sie dort nur, dass ein Fach belegt ist).

type Viewer = Pick<User, "id" | "role" | "isGuest">;

export async function printersFor(user: Viewer, printers: PrinterPublic[], camera: boolean): Promise<PrinterPublic[]> {
  if (!user.isGuest) {
    return printers;
  }
  const visible = new Set(await accessibleInventoryIds(user));
  return printers.map((printer) => ({
    ...printer,
    ipAddress: null,
    cameraIpAddress: null,
    // Ohne Freigabe zeigt die Karte gar kein Kamerafeld
    hasCamera: camera && printer.hasCamera,
    serialNumber: "",
    inventoryName: visible.has(printer.inventoryId) ? printer.inventoryName : "",
    sharedInventoryIds: printer.sharedInventoryIds.filter((id) => visible.has(id))
  }));
}

// Die Faecher, in denen eine Spule liegt, die die Person nicht sehen darf.
async function hiddenSlots(user: Viewer, printerId: string): Promise<Set<number>> {
  const visible = await accessibleInventoryIds(user);
  const rows = await prisma.amsSlotAssignment.findMany({
    where: { printerId, spool: { inventoryId: { notIn: visible } } },
    select: { slotIndex: true }
  });
  return new Set(rows.map((row) => row.slotIndex));
}

export async function amsSlotsFor(user: Viewer, printerId: string, slots: AmsSlotView[]): Promise<AmsSlotView[]> {
  if (!user.isGuest) {
    return slots;
  }
  const hidden = await hiddenSlots(user, printerId);
  return slots.map((slot) =>
    hidden.has(slot.slotIndex)
      ? { slotIndex: slot.slotIndex, reportedMaterial: null, reportedColorHex: null, remainingPercent: null, spoolId: null, spoolLabel: null, occupied: true }
      : slot
  );
}

export async function printerStatusFor(user: Viewer, status: PrinterLiveStatus): Promise<PrinterLiveStatus> {
  if (!user.isGuest) {
    return status;
  }
  const hidden = await hiddenSlots(user, status.printerId);
  return {
    ...status,
    amsSlots: status.amsSlots.map((slot) =>
      hidden.has(slot.slotIndex) ? { ...slot, reportedMaterial: null, reportedColorHex: null, remainingPercent: null } : slot
    )
  };
}

// Ein Gast darf keine Spule aus dem Fach verdraengen, die er nicht sehen darf.
export async function assertGuestMayUseSlot(user: Viewer, printerId: string, slotIndex: number): Promise<void> {
  if (user.isGuest && (await hiddenSlots(user, printerId)).has(slotIndex)) {
    throw new AppError("FORBIDDEN", "In diesem Fach liegt eine Spule, die dir nicht freigegeben ist.");
  }
}
