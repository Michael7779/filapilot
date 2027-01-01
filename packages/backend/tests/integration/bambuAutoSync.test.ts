import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/prisma.js";
import { isDue, runAutoSyncOnce } from "../../src/services/bambuAutoSync.js";
import { BambuCloudError, setBambuCloudClientForTests, type BambuCloudClient } from "../../src/services/bambuCloudClient.js";
import { getConnectionInfo, saveConnection } from "../../src/services/bambuConnectionService.js";
import { runCloudSync } from "../../src/services/bambuSyncRunner.js";
import { disconnectAllPrinters } from "../../src/services/printerRuntime.js";
import { createApp } from "../../src/app.js";
import { createInventoryWithMembers, createLoggedInUser, createPrinterIn, resetInventoryData } from "../helpers/fixtures.js";

const VENDORS = ["Bambu Lab"];
let listCalls = 0;
let failWith: BambuCloudError | null = null;
let taskCalls = 0;

const client: BambuCloudClient = {
  login: () => Promise.reject(new Error("nicht erwartet")),
  sendCode: () => Promise.resolve(),
  loginWithCode: () => Promise.reject(new Error("nicht erwartet")),
  getUserId: () => Promise.resolve("1"),
  listTasks() {
    taskCalls += 1;
    return Promise.reject(new BambuCloudError("blocked"));
  },
  listFilaments() {
    listCalls += 1;
    if (failWith) {
      return Promise.reject(failWith);
    }
    return Promise.resolve([{ id: 7, filamentVendor: "Bambu Lab", filamentType: "PLA", filamentName: "PLA Basic", color: "#FF0000FF", netWeight: 400, totalNetWeight: 1000, status: 0 }]);
  }
};

async function setInterval(minutes: number): Promise<void> {
  await prisma.settings.upsert({ where: { id: 1 }, update: { bambuAutoSyncMinutes: minutes }, create: { id: 1, backupFolderPath: "backup-test", bambuAutoSyncMinutes: minutes } });
}

describe("Automatischer Bambu-Abgleich", () => {
  let lager = "";
  const now = new Date("2026-09-26T12:00:00Z");

  before(async () => {
    await resetInventoryData();
    const user = await createLoggedInUser(createApp(), "autosyncowner");
    lager = (await createInventoryWithMembers("Auto-Lager", [{ userId: user.id, role: "OWNER" }])).id;
  });

  beforeEach(async () => {
    setBambuCloudClientForTests(client);
    listCalls = 0;
    taskCalls = 0;
    failWith = null;
    await prisma.bambuConnection.deleteMany();
    await prisma.spool.deleteMany({ where: { inventoryId: lager } });
    await saveConnection({ inventoryId: lager, region: "global", token: "TOKEN-X", connectedByName: "autosyncowner" });
  });

  after(async () => {
    // Ein abgelaufenes Token verbindet die Cloud-Drucker neu - deren Timer sonst den Testlauf offen halten.
    disconnectAllPrinters();
    setBambuCloudClientForTests(null);
    await setInterval(0);
    await prisma.spool.deleteMany();
    await prisma.material.deleteMany({ where: { manufacturer: { name: { in: VENDORS } } } });
    await prisma.manufacturer.deleteMany({ where: { name: { in: VENDORS } } });
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("isDue: nie versucht oder Intervall abgelaufen", () => {
    assert.equal(isDue(null, 60, now), true);
    assert.equal(isDue(new Date("2026-09-26T11:30:00Z"), 60, now), false);
    assert.equal(isDue(new Date("2026-09-26T11:00:00Z"), 60, now), true);
  });

  it("tut nichts, solange das Intervall auf 0 (aus) steht", async () => {
    await setInterval(0);
    assert.equal(await runAutoSyncOnce({ now, pauseMs: 0 }), 0);
    assert.equal(listCalls, 0);
  });

  it("gleicht faellige Verbindungen ab, vermerkt automatisch + Zeit, und versucht es erst nach dem Intervall wieder", async () => {
    await setInterval(60);
    assert.equal(await runAutoSyncOnce({ now, pauseMs: 0 }), 1);
    assert.equal(listCalls, 1);
    const created = await prisma.spool.findFirst({ where: { inventoryId: lager, bambuCloudId: "7" } });
    assert.ok(created);
    const info = await getConnectionInfo(lager);
    assert.equal(info.lastSyncAuto, true);
    assert.ok(info.lastSyncAt);
    assert.equal(info.lastSyncError, null);
    // Die neue Spule bekommt einen eigenen Verlauf-Eintrag (unter "System", da automatisch gelaufen)
    const history = await prisma.auditLog.findMany({ where: { area: "SPOOL", entityId: created.id } });
    assert.equal(history.length, 1);
    assert.equal(history[0]?.action, "CREATE");
    assert.equal(history[0]?.username, "System");

    assert.equal(await runAutoSyncOnce({ now: new Date(Date.now() + 10 * 60_000), pauseMs: 0 }), 0);
    assert.equal(listCalls, 1);

    // Ein weiterer, faelliger Abgleich ohne echte Aenderung (gleicher Cloud-Stand) schreibt keinen weiteren Eintrag
    await prisma.bambuConnection.updateMany({ data: { lastAttemptAt: null } });
    assert.equal(await runAutoSyncOnce({ now, pauseMs: 0 }), 1);
    assert.equal(listCalls, 2);
    assert.equal(await prisma.auditLog.count({ where: { area: "SPOOL", entityId: created.id } }), 1);
  });

  it("fragt die Druckhistorie nur beim Abgleich von Hand ab - ihr Fehler stoert den Abgleich nicht", async () => {
    await setInterval(60);
    const { id } = await createPrinterIn(lager);
    await prisma.printer.update({ where: { id }, data: { connectionMode: "CLOUD" } });
    await runAutoSyncOnce({ now, pauseMs: 0 });
    assert.equal(taskCalls, 0);
    const summary = await runCloudSync(lager, { id: null, username: "autosyncowner" }, false);
    assert.equal(summary.archiveBlocked, false);
    assert.equal(taskCalls, 1);
    assert.equal((await getConnectionInfo(lager)).lastSyncError, null);
  });

  it("merkt Fehler mit Grund und versucht nicht sofort erneut; eine abgelaufene Anmeldung wird nicht weiter versucht", async () => {
    await setInterval(60);
    failWith = new BambuCloudError("blocked");
    assert.equal(await runAutoSyncOnce({ now, pauseMs: 0 }), 1);
    const info = await getConnectionInfo(lager);
    assert.ok(info.lastSyncError);
    assert.equal(info.lastSyncAt, null);
    assert.equal(await runAutoSyncOnce({ now: new Date(Date.now() + 10 * 60_000), pauseMs: 0 }), 0);

    await prisma.bambuConnection.updateMany({ data: { lastAttemptAt: null } });
    failWith = new BambuCloudError("unauthorized");
    await runAutoSyncOnce({ now, pauseMs: 0 });
    const expired = await getConnectionInfo(lager);
    assert.deepEqual([expired.connected, expired.expired], [false, true]);
    // Auch wenn das Intervall laengst um ist: ohne neue Anmeldung wird Bambu nicht mehr gefragt
    assert.equal(await runAutoSyncOnce({ now: new Date(Date.now() + 24 * 60 * 60_000), pauseMs: 0 }), 0);
  });
});
