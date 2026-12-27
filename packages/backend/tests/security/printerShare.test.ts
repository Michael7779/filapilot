import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { disconnectAllPrinters } from "../../src/services/printerRuntime.js";
import { setBambuCloudClientForTests, type BambuCloudClient } from "../../src/services/bambuCloudClient.js";
import { saveConnection } from "../../src/services/bambuConnectionService.js";
import { createInventoryWithMembers, createLoggedInUser, createPrinterIn, createSpoolIn, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

describe("Drucker mit einem Lager teilen - Negativ-Tests", () => {
  const app = createApp();
  let owner: TestUser;
  let mickyOwner: TestUser;
  let mickyEditor: TestUser;
  let petraEditor: TestUser;
  let petraViewer: TestUser;
  let outsider: TestUser;
  let mickyId = "";
  let petraId = "";
  let strangerId = "";
  let printerId = "";
  let serialNumber = "";
  let mickySpool = "";
  let petraSpool = "";
  let strangerSpool = "";

  const call = (method: "get" | "put" | "post" | "patch" | "delete", url: string, user: TestUser | null, body: object = {}) => {
    const req = request(app)[method](url);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };
  const shareWith = (user: TestUser | null, inventoryIds: unknown) => call("put", `/api/printers/${printerId}/shares`, user, { inventoryIds } as object);
  const assign = (user: TestUser, slot: number, spoolId: string | null) => call("put", `/api/printers/${printerId}/ams-slots/${slot}`, user, { spoolId });
  const list = (user: TestUser, inventoryId: string) => call("get", `/api/printers?inventoryId=${inventoryId}`, user);
  const shares = () => prisma.printerShare.count();

  before(async () => {
    await resetInventoryData();
    owner = await createLoggedInUser(app, "shareowner");
    mickyOwner = await createLoggedInUser(app, "sharemickyowner");
    mickyEditor = await createLoggedInUser(app, "sharemickyeditor");
    petraEditor = await createLoggedInUser(app, "sharepetraeditor");
    petraViewer = await createLoggedInUser(app, "sharepetraviewer");
    outsider = await createLoggedInUser(app, "shareoutsider");
    mickyId = (
      await createInventoryWithMembers("Micky", [
        { userId: owner.id, role: "OWNER" },
        { userId: mickyOwner.id, role: "OWNER" },
        { userId: mickyEditor.id, role: "EDITOR" }
      ])
    ).id;
    petraId = (
      await createInventoryWithMembers("Petra", [
        { userId: owner.id, role: "OWNER" },
        { userId: petraEditor.id, role: "EDITOR" },
        { userId: petraViewer.id, role: "VIEWER" }
      ])
    ).id;
    strangerId = (await createInventoryWithMembers("Fremdlager", [{ userId: outsider.id, role: "OWNER" }])).id;
    printerId = (await createPrinterIn(mickyId, "P1S")).id;
    serialNumber = (await prisma.printer.findUniqueOrThrow({ where: { id: printerId } })).serialNumber;
    mickySpool = (await createSpoolIn(mickyId, "Schwarz")).id;
    petraSpool = (await createSpoolIn(petraId, "Weiß")).id;
    strangerSpool = (await createSpoolIn(strangerId, "Blau")).id;
  });

  after(async () => {
    disconnectAllPrinters();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("ohne Teilen sieht das andere Lager nichts", async () => {
    assert.deepEqual((await list(petraViewer, petraId)).body.data, []);
    assert.equal((await call("get", `/api/printers/${printerId}/status`, petraViewer)).status, 404);
    assert.equal((await assign(petraEditor, 0, petraSpool)).status, 404);
  });

  it("verweigert das Teilen: anonym 401, Bearbeiter 403, ohne Zugriff aufs Lager 404", async () => {
    assert.equal((await shareWith(null, [petraId])).status, 401);
    assert.equal((await shareWith(mickyEditor, [petraId])).status, 403);
    assert.equal((await shareWith(petraEditor, [petraId])).status, 404);
    assert.equal((await shareWith(outsider, [strangerId])).status, 404);
    assert.equal(await shares(), 0);
  });

  it("teilt nur in Lager, in denen man selbst Besitzer ist, und prueft die Eingabe", async () => {
    assert.equal((await shareWith(mickyOwner, [petraId])).status, 404);
    assert.equal((await shareWith(owner, [strangerId])).status, 404);
    assert.equal((await shareWith(owner, [mickyId])).status, 400);
    assert.equal((await shareWith(owner, ["keine-id"])).status, 400);
    assert.equal((await call("put", `/api/printers/${printerId}/shares`, owner, { inventoryIds: [petraId], name: "x" })).status, 400);
    assert.equal(await shares(), 0);
  });

  it("zeigt den geteilten Drucker im anderen Lager, ohne Geheimnisse; Betrachter lesen nur", async () => {
    const res = await shareWith(owner, [petraId]);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.sharedInventoryIds, [petraId]);

    const listed = await list(petraViewer, petraId);
    assert.deepEqual(listed.body.data.map((printer: { id: string }) => printer.id), [printerId]);
    assert.equal(Object.hasOwn(listed.body.data[0], "accessCode"), false);
    assert.equal(listed.body.data[0].inventoryName, "Micky");
    assert.equal((await list(petraViewer, "all")).body.data.length, 1);
    assert.equal((await call("get", `/api/printers/${printerId}/status`, petraViewer)).status, 200);
    assert.equal((await call("get", `/api/printers/${printerId}/ams-slots`, petraViewer)).status, 200);
    assert.equal((await call("get", `/api/print-jobs?inventoryId=${petraId}&printerId=${printerId}`, petraViewer)).status, 200);
    assert.equal((await call("post", `/api/printers/${printerId}/light`, petraViewer, { on: true })).status, 403);
    assert.equal((await assign(petraViewer, 0, petraSpool)).status, 403);
    assert.equal((await call("get", `/api/printers/${printerId}/status`, outsider)).status, 404);
  });

  it("Bearbeiter ordnen nur Spulen ihres Lagers zu und leeren keine fremden Faecher", async () => {
    assert.equal((await assign(petraEditor, 0, petraSpool)).status, 200);
    assert.equal((await assign(owner, 1, mickySpool)).status, 200);
    assert.equal((await assign(petraEditor, 2, mickySpool)).status, 404);
    assert.equal((await assign(petraEditor, 1, null)).status, 404);
    assert.equal((await assign(mickyEditor, 0, null)).status, 404);
    assert.equal((await assign(mickyEditor, 2, petraSpool)).status, 404);
    assert.equal((await assign(owner, 2, strangerSpool)).status, 400);
    const slots = await prisma.amsSlotAssignment.findMany({ orderBy: { slotIndex: "asc" } });
    assert.deepEqual(slots.map((slot) => [slot.slotIndex, slot.spoolId]), [[0, petraSpool], [1, mickySpool]]);
    const view = await call("get", `/api/printers/${printerId}/ams-slots`, petraViewer);
    assert.deepEqual(view.body.data.map((slot: { inventoryName: string }) => slot.inventoryName), ["Petra", "Micky"]);
    // Im Fach steckt immer nur eine Rolle: die eigene Spule darf die eines anderen Lagers ersetzen
    assert.equal((await assign(petraEditor, 1, petraSpool)).status, 200);
    assert.equal((await assign(owner, 1, mickySpool)).status, 200);
  });

  it("der Abgleich bietet ohne Recht im anderen Lager dessen Spulen nicht an und legt dort nichts an", async () => {
    await saveConnection({ inventoryId: mickyId, region: "global", token: "TOKEN-S", connectedByName: "test" });
    const cloudSpool = { id: "share-new", filamentVendor: "Test Hersteller", filamentType: "PLA", filamentName: "Test PLA", color: "FFFFFF", netWeight: 1000, totalNetWeight: 1000 };
    setBambuCloudClientForTests({ listFilaments: () => Promise.resolve([cloudSpool]), listTasks: () => Promise.resolve([]) } as unknown as BambuCloudClient);
    const sync = (user: TestUser, body: object) => call("post", `/api/inventories/${mickyId}/bambu-import/sync`, user, body);
    const fresh = (await createSpoolIn(petraId, "Frisch", 1000)).id;

    const asked = await sync(mickyEditor, {});
    assert.equal(asked.status, 200);
    assert.deepEqual(asked.body.data.pending[0].targets.map((target: { name: string }) => target.name), ["Micky"]);
    assert.equal(asked.body.data.pending[0].candidates.some((candidate: { spoolId: string }) => candidate.spoolId === fresh), false);
    assert.equal((await sync(mickyEditor, { decisions: { "share-new": null }, targets: { "share-new": petraId } })).status, 404);
    assert.equal((await sync(mickyEditor, { decisions: {}, targets: { "share-new": "keine-id" } })).status, 400);
    assert.equal((await sync(petraEditor, {})).status, 404);

    assert.equal((await sync(mickyEditor, { decisions: { "share-new": fresh } })).status, 200);
    assert.equal((await prisma.spool.findUniqueOrThrow({ where: { id: fresh } })).bambuCloudId, null);
    await prisma.spool.deleteMany({ where: { OR: [{ id: fresh }, { bambuCloudId: "share-new" }] } });
    await prisma.bambuConnection.deleteMany();
    setBambuCloudClientForTests(null);
  });

  it("Verbindung, Kamera, Loeschen und Teilen bleiben beim Besitzer des Drucker-Lagers", async () => {
    assert.equal((await call("patch", `/api/printers/${printerId}`, petraEditor, { name: "Meins" })).status, 404);
    assert.equal((await call("delete", `/api/printers/${printerId}`, petraEditor)).status, 404);
    assert.equal((await call("put", `/api/printers/${printerId}/camera`, petraEditor, { ipAddress: "192.168.1.5", accessCode: "12345678" })).status, 404);
    assert.equal((await shareWith(petraEditor, [])).status, 404);
    assert.equal(await shares(), 1);
  });

  it("nennt beim zweiten Anlegen desselben Druckers das Lager nur, wenn man Zugriff darauf hat", async () => {
    const body = (inventoryId: string) => ({ name: "Kopie", connectionMode: "CLOUD", serialNumber, syncMode: "PERIODIC", syncIntervalSeconds: 60, inventoryId });
    const own = await call("post", "/api/printers", owner, body(petraId));
    assert.equal(own.status, 409);
    assert.match(own.body.error.message, /Micky/);
    const foreign = await call("post", "/api/printers", outsider, body(strangerId));
    assert.equal(foreign.status, 409);
    assert.doesNotMatch(foreign.body.error.message, /Micky/);
  });

  it("nimmt beim Beenden des Teilens die Faecher und den Zugriff zurueck", async () => {
    assert.equal((await shareWith(mickyOwner, [])).status, 200);
    assert.equal(await shares(), 0);
    const slots = await prisma.amsSlotAssignment.findMany();
    assert.deepEqual(slots.map((slot) => slot.spoolId), [mickySpool]);
    assert.equal((await call("get", `/api/printers/${printerId}/status`, petraViewer)).status, 404);
  });

  it("beendet das Teilen, wenn der Drucker in ein anderes Lager verschoben wird", async () => {
    assert.equal((await shareWith(owner, [petraId])).status, 200);
    assert.equal((await call("patch", `/api/printers/${printerId}`, owner, { inventoryId: petraId })).status, 200);
    assert.equal(await shares(), 0);
  });
});
