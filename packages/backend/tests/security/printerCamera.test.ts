// Die IP-Adressen sind Testdaten; die Verbindung ist nachgebaut, dorthin wird nichts aufgebaut.
/* eslint-disable sonarjs/no-hardcoded-ip */
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { closeAllCameras, setCameraConnectorForTests } from "../../src/services/bambuCamera.js";
import {
  createInventoryWithMembers,
  createLoggedInUser,
  createPrinterIn,
  resetInventoryData,
  type TestUser
} from "../helpers/fixtures.js";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(30, 3), Buffer.from([0xff, 0xd9])]);
const SECRET = "CAMSECRET1";

// Nachgebauter Drucker: schickt nach der Anmeldung ein Bild - oder lehnt ab.
function fakeConnector(hosts: string[], reject: () => boolean) {
  return (host: string, onConnect: () => void) => {
    hosts.push(host);
    const socket = Object.assign(new EventEmitter(), {
      write: () => {
        setImmediate(() => {
          if (reject()) {
            socket.emit("close");
            return;
          }
          const header = Buffer.alloc(16);
          header.writeUInt32LE(JPEG.length, 0);
          socket.emit("data", Buffer.concat([header, JPEG]));
        });
      },
      destroy: () => undefined
    });
    setImmediate(onConnect);
    return socket;
  };
}

describe("Kamera eines Druckers - Negativ-Tests", () => {
  const app = createApp();
  let owner: TestUser;
  let editor: TestUser;
  let viewer: TestUser;
  let outsider: TestUser;
  let lagerId = "";
  let printerId = "";
  const hosts: string[] = [];
  let rejecting = false;

  before(async () => {
    await resetInventoryData();
    owner = await createLoggedInUser(app, "camowner");
    editor = await createLoggedInUser(app, "cameditor");
    viewer = await createLoggedInUser(app, "camviewer");
    outsider = await createLoggedInUser(app, "camoutsider");
    lagerId = (
      await createInventoryWithMembers("Kamera-Lager", [
        { userId: owner.id, role: "OWNER" },
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    await createInventoryWithMembers("Kamera-Fremd", [{ userId: outsider.id, role: "OWNER" }]);
  });

  beforeEach(async () => {
    closeAllCameras();
    hosts.length = 0;
    rejecting = false;
    setCameraConnectorForTests(fakeConnector(hosts, () => rejecting));
    await prisma.printer.deleteMany();
    printerId = (await createPrinterIn(lagerId, "P1S")).id;
    await prisma.printer.update({ where: { id: printerId }, data: { connectionMode: "CLOUD", ipAddress: null, accessCode: null } });
  });

  after(async () => {
    closeAllCameras();
    setCameraConnectorForTests(null);
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const as = (user: TestUser | null, req: request.Test): request.Test => (user ? req.set("Cookie", user.cookie) : req);
  const frame = (user: TestUser | null) => as(user, request(app).get(`/api/printers/${printerId}/camera/frame`));
  const save = (user: TestUser | null, body: object) => as(user, request(app).put(`/api/printers/${printerId}/camera`).send(body));
  const remove = (user: TestUser | null) => as(user, request(app).delete(`/api/printers/${printerId}/camera`));
  const good = { ipAddress: "192.168.1.50", accessCode: SECRET };

  it("laesst ohne Anmeldung (401) und aus fremdem Lager (404) nichts zu", async () => {
    for (const [user, status] of [[null, 401], [outsider, 404]] as const) {
      assert.equal((await frame(user)).status, status);
      assert.equal((await save(user, good)).status, status);
      assert.equal((await remove(user)).status, status);
    }
    assert.deepEqual(hosts, []);
  });

  it("laesst nur den Besitzer einrichten und entfernen (403)", async () => {
    for (const user of [editor, viewer]) {
      assert.equal((await save(user, good)).status, 403);
      assert.equal((await remove(user)).status, 403);
    }
    assert.equal((await prisma.printer.findUniqueOrThrow({ where: { id: printerId } })).cameraIpAddress, null);
  });

  it("nimmt nur Adressen aus dem Heimnetz und verlangt beim ersten Mal den Access Code (400)", async () => {
    for (const ipAddress of ["8.8.8.8", "127.0.0.1", "169.254.169.254", "drucker.example.com", "::1"]) {
      assert.equal((await save(owner, { ipAddress, accessCode: SECRET })).status, 400, ipAddress);
    }
    assert.equal((await save(owner, { ipAddress: "192.168.1.50" })).status, 400);
    assert.equal((await save(owner, { ipAddress: "192.168.1.50", accessCode: "x".repeat(40) })).status, 400);
  });

  it("richtet die Kamera nicht bei lokal verbundenen Druckern ein (400)", async () => {
    await prisma.printer.update({ where: { id: printerId }, data: { connectionMode: "LOCAL", ipAddress: "192.168.1.9", accessCode: "abc" } });
    assert.equal((await save(owner, good)).status, 400);
  });

  it("gibt den Access Code nie zurueck, auch nicht im Protokoll", async () => {
    const saved = await save(owner, good);
    assert.equal(saved.status, 200);
    assert.deepEqual([saved.body.data.hasCamera, saved.body.data.cameraIpAddress], [true, "192.168.1.50"]);
    const list = await as(viewer, request(app).get(`/api/printers?inventoryId=${lagerId}`));
    const audit = await prisma.auditLog.findMany({ where: { entityId: printerId } });
    assert.ok(audit.length > 0);
    assert.doesNotMatch(JSON.stringify([saved.body, list.body, audit]), new RegExp(SECRET));
  });

  it("liefert das Bild an Mitglieder und merkt sich den Access Code beim Aendern der Adresse", async () => {
    assert.equal((await save(owner, good)).status, 200);
    const image = await frame(viewer);
    assert.equal(image.status, 200);
    assert.equal(image.headers["content-type"], "image/jpeg");
    assert.equal(image.headers["cache-control"], "no-store");
    assert.deepEqual(image.body, JPEG);

    assert.equal((await save(owner, { ipAddress: "192.168.1.51" })).status, 200);
    assert.equal((await frame(viewer)).status, 200);
    assert.deepEqual(hosts, ["192.168.1.50", "192.168.1.51"]);
  });

  it("nennt bei Fehlschlag den Grund ohne Interna (409) und ohne Einrichtung 404", async () => {
    assert.equal((await frame(owner)).status, 404);
    await save(owner, good);
    rejecting = true;
    const failed = await frame(owner);
    assert.equal(failed.status, 409);
    assert.match(failed.body.error.message, /Access Code/);
    assert.doesNotMatch(JSON.stringify(failed.body), new RegExp(`${SECRET}|192\\.168|stack`));
  });

  it("entfernt die Einrichtung samt Access Code", async () => {
    await save(owner, good);
    assert.equal((await remove(owner)).status, 200);
    const row = await prisma.printer.findUniqueOrThrow({ where: { id: printerId } });
    assert.deepEqual([row.cameraIpAddress, row.cameraAccessCode], [null, null]);
    assert.equal((await frame(owner)).status, 404);
  });
});
