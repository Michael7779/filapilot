import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { broadcastPrinterStatus } from "../../src/socket.js";
import { reportPrinterStatus, setSharedInventories } from "../../src/services/printerRuntime.js";
import { captureSocketEmissions } from "../helpers/socketSpy.js";

const status = { printerId: "p-share", connected: true, printing: false, printState: "unknown" as const, currentJobName: null, progressPercent: null, remainingSeconds: null, amsSlots: [] };

describe("Live-Status eines geteilten Druckers", () => {
  const emissions = captureSocketEmissions();

  it("geht an das Lager des Druckers und die mitnutzenden, an sonst niemanden", () => {
    setSharedInventories("p-share", ["petra"]);
    reportPrinterStatus({ id: "p-share", inventoryId: "micky", syncMode: "LIVE", connectionMode: "CLOUD" }, status);
    assert.deepEqual(emissions.filter((entry) => entry.event === "printer:status").map((entry) => entry.room), [["inventory:micky", "inventory:petra"]]);
  });

  it("sendet ohne Lager nichts (eine leere Raum-Liste wuerde alle erreichen)", () => {
    emissions.length = 0;
    broadcastPrinterStatus(status, []);
    assert.deepEqual(emissions, []);
  });
});
