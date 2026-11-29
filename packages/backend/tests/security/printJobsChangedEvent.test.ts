import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import type { PrinterLiveStatus } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import { setBambuCloudClientForTests, type BambuCloudClient } from "../../src/services/bambuCloudClient.js";
import { saveConnection } from "../../src/services/bambuConnectionService.js";
import { recordPrintHistory } from "../../src/services/printHistory.js";
import { processPrinterStatus, resetPrintJobTrackerForTests } from "../../src/services/printJobTracker.js";
import { inventoryRoom } from "../../src/socket.js";
import { createInventoryWithMembers, createPrinterIn, createSpoolIn, resetInventoryData } from "../helpers/fixtures.js";
import { captureSocketEmissions } from "../helpers/socketSpy.js";

const ACTOR = { id: null, username: "System" };

function status(printState: PrinterLiveStatus["printState"], remainingPercent: number): PrinterLiveStatus {
  return {
    printerId: "x",
    connected: true,
    printing: printState === "running",
    printState,
    currentJobName: "Teil",
    progressPercent: null,
    remainingSeconds: null,
    amsSlots: [{ slotIndex: 0, reportedMaterial: "PLA", reportedColorHex: null, remainingPercent }]
  };
}

describe("Meldung 'Druckauftraege geaendert' - nur an das Lager des Druckers", () => {
  const emissions = captureSocketEmissions();
  let lagerId = "";
  let printerId = "";
  let spoolId = "";
  let tasks: unknown[] = [];

  const client = { listTasks: () => Promise.resolve(tasks) } as unknown as BambuCloudClient;

  const changed = () => emissions.filter((emission) => emission.event === "printjobs:changed");
  const expected = () => [{ room: inventoryRoom(lagerId), event: "printjobs:changed", payload: { inventoryId: lagerId } }];

  before(async () => {
    await resetInventoryData();
    lagerId = (await createInventoryWithMembers("Auftrags-Lager", [])).id;
    await createInventoryWithMembers("Auftrags-Fremd", []);
  });

  beforeEach(async () => {
    setBambuCloudClientForTests(client);
    resetPrintJobTrackerForTests();
    await prisma.printJob.deleteMany();
    await prisma.amsSlotAssignment.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.printer.deleteMany();
    await prisma.bambuConnection.deleteMany();
    await saveConnection({ inventoryId: lagerId, region: "global", token: "TOKEN-E", connectedByName: "test" });
    printerId = (await createPrinterIn(lagerId, "P1S")).id;
    spoolId = (await createSpoolIn(lagerId, "Rot", 500)).id;
    await prisma.amsSlotAssignment.create({ data: { printerId, slotIndex: 0, spoolId } });
    tasks = [];
    emissions.length = 0;
  });

  after(async () => {
    setBambuCloudClientForTests(null);
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const cloudTask = async (): Promise<unknown> => {
    const printer = await prisma.printer.update({ where: { id: printerId }, data: { connectionMode: "CLOUD" } });
    return {
      id: 1,
      status: 2,
      deviceId: printer.serialNumber,
      designTitle: "Teil",
      endTime: new Date(Date.now() + 60_000).toISOString(),
      amsDetailMapping: [{ amsId: 0, slotId: 0, weight: 10, filamentType: "PLA" }]
    };
  };

  it("meldet neu erfasste Cloud-Drucke an das Lager - ohne neue Eintraege bleibt es still", async () => {
    tasks = [await cloudTask()];
    await recordPrintHistory(lagerId, ACTOR);
    assert.deepEqual(changed(), expected());

    emissions.length = 0;
    await recordPrintHistory(lagerId, ACTOR);
    assert.deepEqual(changed(), []);
  });

  it("meldet nichts, wenn der Druck zu keiner Spule passt", async () => {
    tasks = [await cloudTask()];
    await prisma.amsSlotAssignment.deleteMany();
    await recordPrintHistory(lagerId, ACTOR);
    assert.deepEqual(changed(), []);
  });

  it("meldet einen am lokalen Drucker gebuchten Verbrauch, ohne Verbrauch nichts", async () => {
    const printer = { id: printerId, inventoryId: lagerId };
    await processPrinterStatus(printer, status("running", 80));
    await processPrinterStatus(printer, status("finished", 80));
    assert.deepEqual(changed(), []);

    await processPrinterStatus(printer, status("running", 80));
    await processPrinterStatus(printer, status("finished", 60));
    assert.deepEqual(changed(), expected());
  });
});
