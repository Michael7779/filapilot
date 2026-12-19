import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { revealAccessCode } from "../../src/lib/printerSecret.js";
import { ensureAccessCodesEncrypted } from "../../src/services/accessCodeBackfill.js";
import { setPrinterConnectorsForTests } from "../../src/services/printerConnectors.js";
import { disconnectAllPrinters } from "../../src/services/printerRuntime.js";
import { createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

const CODE = "GEHEIM42";

describe("Drucker-Zugriffscodes liegen nie lesbar in der Datenbank", () => {
  const app = createApp();
  let owner: TestUser;
  let lagerId = "";
  const usedCodes: string[] = [];

  const fakeClient = (params: { accessCode?: string }) => {
    if (params.accessCode) {
      usedCodes.push(params.accessCode);
    }
    return { publish: () => undefined, end: () => undefined } as never;
  };

  async function stored(id: string) {
    return prisma.printer.findUniqueOrThrow({ where: { id }, select: { accessCode: true, cameraAccessCode: true } });
  }

  async function createPrinter(serialNumber: string): Promise<string> {
    const res = await request(app)
      .post("/api/printers")
      .set("Cookie", owner.cookie)
      .send({ name: "Werkstatt", ipAddress: "192.0.2.51", serialNumber, accessCode: CODE, syncMode: "LIVE", syncIntervalSeconds: 60, inventoryId: lagerId });
    assert.equal(res.status, 201);
    return res.body.data.id;
  }

  before(async () => {
    setPrinterConnectorsForTests({ local: fakeClient, cloud: fakeClient });
    await resetInventoryData();
    owner = await createLoggedInUser(app, "secretowner");
    lagerId = (await createInventoryWithMembers("Geheim-Lager", [{ userId: owner.id, role: "OWNER" }])).id;
  });

  after(async () => {
    disconnectAllPrinters();
    setPrinterConnectorsForTests(null);
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("speichert den Code verschluesselt und verbindet trotzdem mit dem richtigen Code", async () => {
    const id = await createPrinter("AT-REST-1");
    const row = await stored(id);
    assert.ok(row.accessCode?.startsWith("enc:v1:"), "nicht verschluesselt gespeichert");
    assert.ok(!row.accessCode.includes(CODE));
    assert.equal(revealAccessCode(row.accessCode), CODE);
    assert.equal(usedCodes.at(-1), CODE);
  });

  it("behaelt den Code bei Aenderungen ohne neuen Code und verschluesselt einen neuen", async () => {
    const id = await createPrinter("AT-REST-2");
    const rename = await request(app).patch(`/api/printers/${id}`).set("Cookie", owner.cookie).send({ name: "Keller" });
    assert.equal(rename.status, 200);
    assert.equal(revealAccessCode((await stored(id)).accessCode), CODE);
    assert.equal(usedCodes.at(-1), CODE);

    const change = await request(app).patch(`/api/printers/${id}`).set("Cookie", owner.cookie).send({ accessCode: "NEU12345" });
    assert.equal(change.status, 200);
    const row = await stored(id);
    assert.ok(!row.accessCode?.includes("NEU12345"));
    assert.equal(revealAccessCode(row.accessCode), "NEU12345");
  });

  it("verschluesselt auch den Kamera-Code eines Cloud-Druckers", async () => {
    const id = await createPrinter("AT-REST-3");
    disconnectAllPrinters();
    await prisma.printer.update({ where: { id }, data: { connectionMode: "CLOUD", ipAddress: null, accessCode: null } });
    const res = await request(app).put(`/api/printers/${id}/camera`).set("Cookie", owner.cookie).send({ ipAddress: "192.168.1.60", accessCode: CODE });
    assert.equal(res.status, 200);
    const row = await stored(id);
    assert.ok(row.cameraAccessCode?.startsWith("enc:v1:") && !row.cameraAccessCode.includes(CODE));
    assert.equal(revealAccessCode(row.cameraAccessCode), CODE);
  });

  it("verschluesselt vorhandene Klartext-Codes nach und ist beim zweiten Lauf ohne Wirkung", async () => {
    const id = await createPrinter("AT-REST-4");
    await prisma.printer.update({ where: { id }, data: { accessCode: "ALT00001", cameraAccessCode: "ALT00002" } });
    await ensureAccessCodesEncrypted();
    const first = await stored(id);
    assert.equal(revealAccessCode(first.accessCode), "ALT00001");
    assert.equal(revealAccessCode(first.cameraAccessCode), "ALT00002");
    assert.ok(first.accessCode?.startsWith("enc:v1:") && first.cameraAccessCode?.startsWith("enc:v1:"));
    await ensureAccessCodesEncrypted();
    assert.deepEqual(await stored(id), first);
  });

  it("liefert bei einem nicht lesbaren Code nichts (anderer Server-Schluessel)", () => {
    assert.equal(revealAccessCode("enc:v1:kaputt.kaputt.kaputt"), null);
    assert.equal(revealAccessCode(null), null);
    assert.equal(revealAccessCode("klartext-alt"), "klartext-alt");
  });
});
