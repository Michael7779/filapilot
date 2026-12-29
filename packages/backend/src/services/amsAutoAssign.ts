import {
  colorDistanceSquared,
  differsFromReportedMaterial,
  normalizeHexColor,
  type AmsSlotStatus,
  type BambuSpool,
  type PrinterLiveStatus
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { logger } from "../logger.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { getLatestStatus } from "./printerRuntime.js";
import { broadcastAmsChanged } from "../socket.js";
import { MAX_COLOR_DISTANCE_SQUARED } from "./unopenedSpoolMatch.js";
import { inventoriesOfPrinter, printersOfInventories } from "./printerSharing.js";
import { cloudSlotIndex, toSlotNumber } from "./cloudSlot.js";

export { cloudSlotIndex };

// Ordnet nach einem Cloud-Abgleich die Spulen den AMS-Faechern zu, so wie die Bambu-Cloud sie meldet (Drucker, AMS, Fach).
//
// Threat-Model: Die Angaben stammen aus dem verbundenen Bambu-Konto; falsche Werte wuerden Verbrauch auf falsche oder fremde
// Spulen buchen. Serverseitig erzwungen: nur Drucker, die das abgeglichene Lager nutzt, nur Spulen, die dieses Bambu-Konto kennt
// UND deren Lager den Drucker nutzt (ab 0.81.0 geteilte Drucker), nur Faecher, in denen der Drucker live
// dasselbe Material und eine passende Farbe meldet (die Zaehlweise der Cloud ist nicht dokumentiert), nie ueber eine von Hand
// gewaehlte Spule, waehrend eines Drucks nur in Faechern, die leer sind oder deren Spule dem Live-Bericht widerspricht (eine
// bestaetigte Zuordnung traegt die laufende Verbrauchserfassung). Negativ-Tests: tests/integration/amsAutoAssign.test.ts.

export interface AutoAssignDeps {
  statusOf: (printerId: string) => PrinterLiveStatus;
}

export interface AutoAssignResult {
  assigned: number;
  cleared: number;
}

function matchesLive(spool: BambuSpool, live: AmsSlotStatus): boolean {
  const type = (spool.filamentType ?? "").trim().toUpperCase();
  if (!type || type !== (live.reportedMaterial ?? "").trim().toUpperCase()) {
    return false;
  }
  const color = normalizeHexColor(spool.color);
  return !color || !live.reportedColorHex || colorDistanceSquared(color, live.reportedColorHex) <= MAX_COLOR_DISTANCE_SQUARED;
}

function isOnPrinter(spool: BambuSpool, serialNumber: string): boolean {
  return spool.inPrinter === true && typeof spool.devId === "string" && spool.devId.trim().toUpperCase() === serialNumber.trim().toUpperCase();
}

interface AssignedSpool {
  colorHex: string | null;
  colorHex2: string | null;
  material: { name: string };
}

// Passt die zugeordnete Spule nachweislich nicht zu dem, was der Drucker im Fach meldet (Materialart oder Farbe)?
function contradictsLive(spool: AssignedSpool, live: AmsSlotStatus): boolean {
  if (differsFromReportedMaterial(spool.material.name, live.reportedMaterial)) {
    return true;
  }
  const reported = live.reportedColorHex;
  const colors = [spool.colorHex, spool.colorHex2].filter((color): color is string => color !== null);
  return Boolean(reported) && colors.length > 0 && colors.every((color) => colorDistanceSquared(color, reported ?? "") > MAX_COLOR_DISTANCE_SQUARED);
}

interface PrinterRow {
  id: string;
  name: string;
  serialNumber: string;
  inventoryId: string;
  shares: { inventoryId: string }[];
}

interface KnownSpool {
  id: string;
  inventoryId: string;
}

interface Run {
  inventory: { id: string; name: string };
  actor: AuditActor;
  cloud: BambuSpool[];
  // Cloud-ID -> Spule, die dieses Bambu-Konto kennt (ohne archivierte)
  spools: Map<string | null, KnownSpool>;
  result: AutoAssignResult;
}

async function note(run: Run, printer: PrinterRow, description: string): Promise<void> {
  await recordAudit({
    actor: run.actor,
    action: "EVENT",
    area: "PRINTER",
    entityId: printer.id,
    inventory: run.inventory,
    description: `${printer.name}: ${description}`
  });
}

// Welche Spulen die Cloud fuer dieses Fach nennt UND zum Live-Bericht passen.
function candidatesFor(run: Run, printer: PrinterRow, live: AmsSlotStatus): string[] {
  const inventories = inventoriesOfPrinter(printer);
  return run.cloud
    .filter((spool) => isOnPrinter(spool, printer.serialNumber))
    .filter((spool) => cloudSlotIndex(spool.amsId, spool.slotId) === live.slotIndex && matchesLive(spool, live))
    .map((spool) => run.spools.get(spool.id))
    .filter((known): known is KnownSpool => known !== undefined && inventories.includes(known.inventoryId))
    .map((known) => known.id);
}

// Eine Spule, die dieses Bambu-Konto nicht kennt und die nicht aus dem abgeglichenen Lager stammt (ein anderes Lager mit eigenem
// Konto hat sie zugeordnet): darueber kann dieser Abgleich nichts aussagen.
function belongsElsewhere(run: Run, spool: { id: string; inventoryId: string }): boolean {
  return spool.inventoryId !== run.inventory.id && ![...run.spools.values()].some((known) => known.id === spool.id);
}

async function clearSlot(run: Run, printer: PrinterRow, slotIndex: number): Promise<void> {
  await prisma.amsSlotAssignment.deleteMany({ where: { printerId: printer.id, slotIndex, autoAssigned: true } });
  run.result.cleared += 1;
  await note(run, printer, `Slot ${slotIndex} automatisch geleert`);
}

async function fillSlot(run: Run, printer: PrinterRow, slotIndex: number, spoolId: string): Promise<boolean> {
  const manualElsewhere = await prisma.amsSlotAssignment.count({
    where: { spoolId, autoAssigned: false }
  });
  if (manualElsewhere > 0) {
    return false;
  }
  const values = { spoolId, autoAssigned: true, assignedAt: new Date(), baselineRemainPercent: null, baselineRemainingG: null };
  await prisma.$transaction([
    prisma.amsSlotAssignment.deleteMany({ where: { spoolId, autoAssigned: true, NOT: { printerId: printer.id, slotIndex } } }),
    prisma.amsSlotAssignment.upsert({
      where: { printerId_slotIndex: { printerId: printer.id, slotIndex } },
      create: { printerId: printer.id, slotIndex, ...values },
      update: values
    }),
    prisma.spool.updateMany({ where: { id: spoolId, openedAt: null }, data: { openedAt: new Date() } })
  ]);
  run.result.assigned += 1;
  await note(run, printer, `Slot ${slotIndex} automatisch zugeordnet`);
  return true;
}

async function updateSlot(run: Run, printer: PrinterRow, live: AmsSlotStatus, printing: boolean): Promise<void> {
  const current = await prisma.amsSlotAssignment.findUnique({
    where: { printerId_slotIndex: { printerId: printer.id, slotIndex: live.slotIndex } },
    select: { spoolId: true, autoAssigned: true, spool: { select: { id: true, inventoryId: true, colorHex: true, colorHex2: true, material: { select: { name: true } } } } }
  });
  if (current?.spoolId && !current.autoAssigned) {
    return;
  }
  if (current?.spool && belongsElsewhere(run, current.spool) && !contradictsLive(current.spool, live)) {
    return;
  }
  if (printing && current?.spool && !contradictsLive(current.spool, live)) {
    return;
  }
  const candidates = candidatesFor(run, printer, live);
  const [only] = candidates;
  // Mehrere Kandidaten: lieber nichts aendern als raten. Passt die bisherige Spule noch, ist nichts zu tun.
  if (candidates.length > 1 || (only !== undefined && only === current?.spoolId)) {
    return;
  }
  const filled = only !== undefined && (await fillSlot(run, printer, live.slotIndex, only));
  if (!filled && current?.autoAssigned && current.spoolId) {
    await clearSlot(run, printer, live.slotIndex);
  }
}

// Nur Feldwerte zur Zaehlweise, nie Seriennummern oder Namen - hilft, wenn auf einer Installation nichts zugeordnet wird.
function logPlacements(cloud: BambuSpool[], printers: PrinterRow[]): void {
  const placements = cloud
    .filter((spool) => spool.inPrinter === true)
    .slice(0, 20)
    .map((spool) => ({
      ams: toSlotNumber(spool.amsId),
      slot: toSlotNumber(spool.slotId),
      knownPrinter: printers.some((printer) => isOnPrinter(spool, printer.serialNumber))
    }));
  logger.info("Bambu-Cloud: Lage der Spulen im Drucker", { placements });
}

async function assignForPrinters(
  inventory: { id: string; name: string },
  printers: PrinterRow[],
  cloud: BambuSpool[],
  actor: AuditActor,
  deps: AutoAssignDeps,
  result: AutoAssignResult
): Promise<void> {
  logPlacements(cloud, printers);
  const spools = await prisma.spool.findMany({
    // Auch Spulen, die von diesem Konto-Lager in ein anderes verschoben wurden
    where: { OR: [{ inventoryId: inventory.id }, { bambuAccountInventoryId: inventory.id }], archivedAt: null, transferId: null, bambuCloudId: { not: null } },
    select: { id: true, inventoryId: true, bambuCloudId: true }
  });
  const run: Run = { inventory, actor, cloud, spools: new Map(spools.map((spool) => [spool.bambuCloudId, spool])), result };
  for (const printer of printers) {
    const status = deps.statusOf(printer.id);
    // Ohne Live-Bericht keine Gegenprobe.
    if (!status.connected) {
      continue;
    }
    const printing = status.printState === "running" || status.printState === "paused";
    for (const live of status.amsSlots) {
      await updateSlot(run, printer, live, printing);
    }
  }
}

export async function autoAssignAmsSlots(
  inventory: { id: string; name: string },
  cloud: BambuSpool[],
  actor: AuditActor,
  deps: AutoAssignDeps = { statusOf: getLatestStatus }
): Promise<AutoAssignResult> {
  const result: AutoAssignResult = { assigned: 0, cleared: 0 };
  const printers = await prisma.printer.findMany({
    where: printersOfInventories([inventory.id]),
    select: { id: true, name: true, serialNumber: true, inventoryId: true, shares: { select: { inventoryId: true } } }
  });
  if (printers.length > 0) {
    await assignForPrinters(inventory, printers, cloud, actor, deps, result);
  }
  if (result.assigned + result.cleared > 0) {
    for (const inventoryId of new Set([inventory.id, ...printers.flatMap((printer) => inventoriesOfPrinter(printer))])) {
      broadcastAmsChanged(inventoryId);
    }
  }
  return result;
}
