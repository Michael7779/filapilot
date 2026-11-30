import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import type { PrinterLiveStatus } from "@filapilot/shared";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { chamberLightCommand } from "../../src/services/bambuCommands.js";
import { setBambuCloudClientForTests, type BambuCloudClient } from "../../src/services/bambuCloudClient.js";
import { saveConnection } from "../../src/services/bambuConnectionService.js";
import {
  connectPrinter,
  disconnectAllPrinters,
  reportPrinterStatus,
  whenPrinterConnectStarted
} from "../../src/services/printerRuntime.js";
import { setPrinterConnectorsForTests } from "../../src/services/printerConnectors.js";
import {
  createInventoryWithMembers,
  createLoggedInUser,
  createPrinterIn,
  resetInventoryData,
  type TestUser
} from "../helpers/fixtures.js";

const published: { topic: string; payload: unknown }[] = [];
const fakeClient = () => ({
  publish: (topic: string, payload: string) => {
    published.push({ topic, payload: JSON.parse(payload) });
  },
  end: () => undefined
});

const online = (printerId: string): PrinterLiveStatus => ({
  printerId,
  connected: true,
  printing: false,
  printState: "idle",
  currentJobName: null,
  progressPercent: null,
  remainingSeconds: null,
  amsSlots: []
});

describe("Kammerlicht schalten - Negativ-Tests", () => {
  const app = createApp();
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let lagerId = "";
  let printerId = "";
  let serial = "";

  before(async () => {
    await resetInventoryData();
    editor = await createLoggedInUser(app, "lighteditor");
    viewer = await createLoggedInUser(app, "lightviewer");
    outsider = await createLoggedInUser(app, "lightoutsider");
    lagerId = (
      await createInventoryWithMembers("Licht-Lager", [
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    await createInventoryWithMembers("Licht-Fremd", [{ userId: outsider.id, role: "OWNER" }]);
    setPrinterConnectorsForTests({ local: fakeClient, cloud: fakeClient });
    setBambuCloudClientForTests({ getUserId: () => Promise.resolve("1") } as unknown as BambuCloudClient);
    await saveConnection({ inventoryId: lagerId, region: "global", token: "TOKEN-L", connectedByName: "test" });
  });

  beforeEach(async () => {
    disconnectAllPrinters();
    await prisma.printer.deleteMany();
    printerId = (await createPrinterIn(lagerId, "P1S")).id;
    const printer = await prisma.printer.update({ where: { id: printerId }, data: { connectionMode: "CLOUD" } });
    serial = printer.serialNumber;
    connectPrinter(printer);
    await whenPrinterConnectStarted(printerId);
    reportPrinterStatus(printer, online(printerId));
    published.length = 0;
  });

  after(async () => {
    disconnectAllPrinters();
    setPrinterConnectorsForTests(null);
    setBambuCloudClientForTests(null);
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const light = (user: TestUser | null, body: object) => {
    const req = request(app).post(`/api/printers/${printerId}/light`).send(body);
    return user ? req.set("Cookie", user.cookie) : req;
  };

  it("lehnt anonym (401), fremdes Lager (404) und Betrachter (403) ab, ohne etwas zu senden", async () => {
    assert.equal((await light(null, { on: true })).status, 401);
    assert.equal((await light(outsider, { on: true })).status, 404);
    assert.equal((await light(viewer, { on: true })).status, 403);
    assert.deepEqual(published, []);
  });

  it("nimmt nur an oder aus an - keine eigenen Befehle (400)", async () => {
    for (const body of [{}, { on: "true" }, { on: true, command: "gcode_line" }, { led_node: "work_light" }]) {
      assert.equal((await light(editor, body)).status, 400, JSON.stringify(body));
    }
    assert.deepEqual(published, []);
  });

  it("sendet genau den festen Licht-Befehl an den Drucker und vermerkt ihn im Protokoll", async () => {
    assert.equal((await light(editor, { on: true })).status, 200);
    assert.equal((await light(editor, { on: false })).status, 200);
    assert.deepEqual(published, [
      { topic: `device/${serial}/request`, payload: chamberLightCommand(true) },
      { topic: `device/${serial}/request`, payload: chamberLightCommand(false) }
    ]);
    const audit = await prisma.auditLog.findMany({ where: { entityId: printerId }, orderBy: { createdAt: "asc" } });
    assert.equal(audit.length, 2);
    assert.match(audit[0]?.description ?? "", /Kammerlicht eingeschaltet/);
  });

  it("meldet einen getrennten Drucker (409) und sendet nichts", async () => {
    disconnectAllPrinters();
    const response = await light(editor, { on: true });
    assert.equal(response.status, 409);
    assert.deepEqual(published, []);
  });
});
