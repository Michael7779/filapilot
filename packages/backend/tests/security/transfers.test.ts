import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { Prisma } from "@prisma/client";
import request from "supertest";
import type { CreateTransferInput, TransferBundle } from "@filapilot/shared";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createInventoryWithMembers, createLoggedInUser, createPrinterIn, createSpoolIn, resetInventoryData, type TestUser } from "../helpers/fixtures.js";
import { close, listen, pair, resetPeerData, type Pairing } from "../helpers/peerSetup.js";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 7)]);

describe("Spulen in eine andere Installation verschieben - Negativ-Tests", () => {
  const app = createApp();
  let server: Server;
  let url = "";
  let admin: TestUser;
  let owner: TestUser;
  let editor: TestUser;
  let viewer: TestUser;
  let stranger: TestUser;
  let source = "";
  let target = "";
  let spoolId = "";
  let secondId = "";

  const post = (path: string, user: TestUser, body: object = {}) => request(app).post(path).set("Cookie", user.cookie).send(body);
  const get = (path: string, user: TestUser) => request(app).get(path).set("Cookie", user.cookie);
  const input = (overrides: Partial<CreateTransferInput> = {}): CreateTransferInput => ({
    inventoryId: source,
    spoolIds: [spoolId],
    connectionId: null,
    history: false,
    sameBambuAccount: false,
    printerIds: [],
    ...overrides
  });
  const start = async (overrides: Partial<CreateTransferInput> = {}, user = owner): Promise<string> => {
    const res = await post("/api/transfers", user, input(overrides));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return res.body.data.id;
  };
  const bundleOf = async (id: string): Promise<TransferBundle> => (await get(`/api/transfers/${id}/bundle`, owner)).body.data;
  const spool = (id = spoolId) => prisma.spool.findUniqueOrThrow({ where: { id } });
  const statusOf = async (id: string) => (await prisma.transfer.findUniqueOrThrow({ where: { id_direction: { id, direction: "OUT" } } })).status;

  before(async () => {
    await resetPeerData();
    await resetInventoryData();
    ({ server, url } = await listen(app));
    admin = await createLoggedInUser(app, "moveadmin", "ADMIN");
    owner = await createLoggedInUser(app, "moveowner");
    editor = await createLoggedInUser(app, "moveeditor");
    viewer = await createLoggedInUser(app, "moveviewer");
    stranger = await createLoggedInUser(app, "movestranger");
  });

  beforeEach(async () => {
    await prisma.transfer.deleteMany();
    await prisma.printJob.deleteMany();
    await prisma.printer.deleteMany();
    await prisma.spool.deleteMany();
    await prisma.inventory.deleteMany();
    source = (
      await createInventoryWithMembers("Keller", [
        { userId: owner.id, role: "OWNER" },
        { userId: editor.id, role: "EDITOR" },
        { userId: viewer.id, role: "VIEWER" }
      ])
    ).id;
    target = (await createInventoryWithMembers("Neu", [{ userId: stranger.id, role: "OWNER" }])).id;
    spoolId = (await createSpoolIn(source, "Rot")).id;
    secondId = (await createSpoolIn(source, "Blau")).id;
  });

  after(async () => {
    await close(server);
    await resetPeerData();
    await resetInventoryData();
  });

  it("laesst ohne Anmeldung nichts zu", async () => {
    for (const path of ["/api/transfers", "/api/transfers/offers"]) {
      assert.equal((await request(app).get(path)).status, 401, path);
    }
    assert.equal((await request(app).post("/api/transfers/import").send({})).status, 401);
  });

  it("verlangt Rechte im Quell-Lager: fremd 404, Betrachter 403, ganzes Lager nur als Besitzer", async () => {
    assert.equal((await post("/api/transfers", stranger, input())).status, 404);
    assert.equal((await post("/api/transfers", viewer, input())).status, 403);
    assert.equal((await post("/api/transfers", editor, input({ spoolIds: null }))).status, 403);
    assert.equal((await post("/api/transfers", editor, input())).status, 201);
  });

  it("nimmt keine Spulen eines anderen Lagers mit", async () => {
    const foreign = (await createSpoolIn(target, "Gelb")).id;
    assert.equal((await post("/api/transfers", owner, input({ spoolIds: [spoolId, foreign] }))).status, 404);
    assert.equal((await spool(foreign)).transferId, null);
    assert.equal((await spool()).transferId, null);
  });

  it("sperrt die Spulen, bis die Uebergabe abgeschlossen oder abgebrochen ist", async () => {
    const id = await start();
    const attempts = [
      request(app).patch(`/api/spools/${spoolId}`).set("Cookie", owner.cookie).send({ colorName: "Gruen" }),
      request(app).delete(`/api/spools/${spoolId}`).set("Cookie", owner.cookie),
      post(`/api/spools/${spoolId}/archive`, owner),
      post(`/api/spools/${spoolId}/mark-opened`, owner),
      post(`/api/spools/${spoolId}/weigh`, owner, { measuredWeightG: 500 }),
      post(`/api/spools/${spoolId}/drying`, owner, { temperatureC: 50, durationMinutes: 60, note: null }),
      request(app).put(`/api/spools/${spoolId}/photo`).set("Cookie", owner.cookie).set("Content-Type", "image/png").send(PNG),
      post("/api/spools/move", admin, { inventoryId: source, targetInventoryId: target, spoolIds: [spoolId] }),
      post("/api/spools/bulk/state", owner, { inventoryId: source, spoolIds: [spoolId], action: "archive" }),
      request(app).delete(`/api/inventories/${source}`).set("Cookie", admin.cookie).send({ confirmName: "Keller" })
    ];
    for (const [index, attempt] of attempts.entries()) {
      const res = await attempt;
      assert.equal(res.status, 409, `Versuch ${index}: ${res.status} ${JSON.stringify(res.body)}`);
    }
    assert.equal((await post("/api/transfers", owner, input())).status, 404, "dieselbe Spule nicht zweimal");
    assert.equal((await post(`/api/transfers/${id}/cancel`, owner)).status, 200);
    assert.equal((await spool()).transferId, null);
    assert.equal((await post(`/api/spools/${spoolId}/archive`, owner)).status, 200);
  });

  it("zeigt und schliesst fremde Uebergaben nicht", async () => {
    const id = await start();
    for (const user of [editor, stranger]) {
      assert.deepEqual((await get("/api/transfers", user)).body.data, []);
      assert.equal((await get(`/api/transfers/${id}/bundle`, user)).status, 404);
      assert.equal((await post(`/api/transfers/${id}/complete`, user)).status, 404);
      assert.equal((await post(`/api/transfers/${id}/cancel`, user)).status, 404);
    }
    assert.equal(await statusOf(id), "PENDING");
  });

  it("laesst abgegebene Spulen nicht wiederherstellen, aber loeschen", async () => {
    const id = await start();
    assert.equal((await post(`/api/transfers/${id}/complete`, owner)).status, 200);
    const gone = await spool();
    assert.equal(gone.archiveReason, "TRANSFERRED");
    assert.ok(gone.archivedAt);
    // Abgegebenes zaehlt nicht mehr im Bestand des Lagers
    assert.equal((await get("/api/inventories", owner)).body.data[0].spoolCount, 1);
    assert.equal((await post(`/api/spools/${spoolId}/unarchive`, owner)).status, 409);
    assert.equal((await post("/api/spools/bulk/state", owner, { inventoryId: source, spoolIds: [spoolId], action: "unarchive" })).status, 409);
    assert.equal((await post(`/api/transfers/${id}/complete`, owner)).status, 409);
    assert.equal((await post(`/api/transfers/${id}/cancel`, owner)).status, 409);
    assert.equal((await request(app).delete(`/api/spools/${spoolId}`).set("Cookie", owner.cookie)).status, 200);
  });

  it("gibt ueber eine Datei weder Zugangscode noch ohne Zustimmung die Cloud-Kennung heraus", async () => {
    await prisma.spool.update({ where: { id: spoolId }, data: { bambuCloudId: "cloud-1" } });
    const printer = await createPrinterIn(source);
    await prisma.printer.update({ where: { id: printer.id }, data: { accessCode: "geheimer-code", ipAddress: "192.168.0.9" } });
    const id = await start({ spoolIds: null, printerIds: [printer.id] });
    const bundle = await bundleOf(id);
    assert.ok(!JSON.stringify(bundle).includes("geheimer-code"));
    assert.ok(!JSON.stringify(bundle).includes("cloud-1"));
    assert.equal(bundle.printers.length, 1);
    assert.equal(bundle.inventory?.name, "Keller");
  });

  it("spielt die eigene Datei nicht wieder ein", async () => {
    const bundle = await bundleOf(await start());
    const res = await post("/api/transfers/import", owner, { bundle, target: { inventoryId: source }, takePrinters: false });
    assert.equal(res.status, 409);
  });

  // Die andere Installation wird nachgestellt, indem Uebergabe und Spule hier nach dem Export verschwinden
  async function foreignBundle(): Promise<TransferBundle> {
    const id = await start();
    const bundle = await bundleOf(id);
    await prisma.transfer.deleteMany();
    await prisma.spool.delete({ where: { id: spoolId } });
    return bundle;
  }

  it("schreibt beim Einspielen nur in Lager, die man bearbeiten darf, und nie doppelt", async () => {
    const bundle = await foreignBundle();
    const body = { bundle, target: { inventoryId: target }, takePrinters: false };
    assert.equal((await post("/api/transfers/import", owner, body)).status, 404);
    assert.equal(await prisma.spool.count({ where: { id: spoolId } }), 0);
    const first = await post("/api/transfers/import", stranger, body);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.data.imported, 1);
    assert.equal((await spool()).inventoryId, target);
    await prisma.spool.update({ where: { id: spoolId }, data: { colorName: "Selbst geaendert" } });
    const again = await post("/api/transfers/import", stranger, body);
    assert.equal(again.body.data.imported, 1);
    assert.equal((await spool()).colorName, "Selbst geaendert");
  });

  it("prueft das Paket streng", async () => {
    const bundle = await foreignBundle();
    const send = (broken: object) => post("/api/transfers/import", stranger, { bundle: broken, target: { inventoryId: target }, takePrinters: false });
    assert.equal((await send({ ...bundle, format: "etwas" })).status, 400);
    assert.equal((await send({ ...bundle, extra: true })).status, 400);
    assert.equal((await send({ ...bundle, spools: [{ ...bundle.spools[0], inventoryId: source }] })).status, 400);
    assert.equal((await send({ ...bundle, spools: [bundle.spools[0], bundle.spools[0]] })).status, 400);
    assert.equal((await send({ ...bundle, materials: [] })).status, 400);
    assert.equal(await prisma.spool.count({ where: { id: spoolId } }), 0);
  });

  it("belebt abgegebene Spulen nur fuer jemanden wieder, der ihr altes Lager bearbeiten darf", async () => {
    const id = await start();
    const bundle = await bundleOf(id);
    await post(`/api/transfers/${id}/complete`, owner);
    await prisma.transfer.deleteMany();
    const body = { bundle: { ...bundle, transferId: randomUUID() }, target: { inventoryId: target }, takePrinters: false };
    assert.equal((await post("/api/transfers/import", stranger, body)).status, 403);
    assert.equal((await spool()).archiveReason, "TRANSFERRED");
    const back = await post("/api/transfers/import", admin, body);
    assert.equal(back.status, 200, JSON.stringify(back.body));
    const revived = await spool();
    assert.deepEqual([revived.inventoryId, revived.archiveReason, revived.archivedAt], [target, null, null]);
  });

  describe("ueber eine Verbindung", () => {
    let pairing: Pairing;
    const peer = (method: "get" | "post" | "put" | "delete", path: string, token = pairing.token) =>
      request(app)[method](`/api/peer/v1/transfers${path}`).set("Authorization", `Bearer ${token}`);

    beforeEach(async () => {
      await prisma.peerConnection.deleteMany();
      pairing = await pair(app, admin, url);
    });

    // Die Spulen im angekommenen Paket bekommen neue Kennungen - als laege es bei einer anderen Installation
    async function asForeign(id: string): Promise<string[]> {
      const row = await prisma.transfer.findUniqueOrThrow({ where: { id_direction: { id, direction: "IN" } } });
      const bundle = row.payload as unknown as TransferBundle;
      const ids = bundle.spools.map(() => randomUUID());
      const payload = { ...bundle, spools: bundle.spools.map((entry, index) => ({ ...entry, id: ids[index] })) };
      await prisma.transfer.update({ where: { id_direction: { id, direction: "IN" } }, data: { payload: payload as unknown as Prisma.InputJsonObject } });
      return ids;
    }

    it("erlaubt das nur Admins", async () => {
      assert.equal((await post("/api/transfers", owner, input({ connectionId: pairing.clientId }))).status, 403);
      assert.equal((await spool()).transferId, null);
      for (const path of ["/api/transfers/offers", `/api/transfers/incoming/${randomUUID()}/preview`]) {
        assert.equal((await get(path, owner)).status, 403, path);
      }
    });

    it("verlangt an der Schnittstelle den Schluessel und zeigt anderen Verbindungen nichts", async () => {
      const id = await start({ connectionId: pairing.hostId }, admin);
      assert.equal((await request(app).get("/api/peer/v1/transfers")).status, 401);
      assert.equal((await peer("get", "", "falsch")).status, 401);
      assert.equal((await request(app).post("/api/peer/v1/transfers").send({})).status, 401);
      const other = await pair(app, admin, url, "Zweite", "Dritte");
      assert.deepEqual((await peer("get", "", other.token)).body.data, []);
      for (const [method, path] of [["get", `/${id}/bundle`], ["post", `/${id}/claim`], ["post", `/${id}/result`]] as const) {
        assert.equal((await peer(method, path, other.token).send({ accepted: true })).status, 404, path);
      }
      assert.equal(await statusOf(id), "PENDING");
    });

    it("legt Eingehendes erst nach der Bestaetigung durch einen Admin an", async () => {
      const id = await start({ connectionId: pairing.clientId }, admin);
      const [copyId = ""] = await asForeign(id);
      assert.equal(await prisma.spool.count({ where: { id: copyId } }), 0);
      assert.equal((await post(`/api/transfers/incoming/${id}/accept`, stranger, { target: { inventoryId: target }, takePrinters: false })).status, 403);
      assert.equal((await post(`/api/transfers/${id}/sync`, admin)).body.data.status, "PENDING");
      const accepted = await post(`/api/transfers/incoming/${id}/accept`, admin, { target: { newInventoryName: "Angekommen" }, takePrinters: false });
      assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
      assert.equal(accepted.body.data.imported, 1);
      assert.equal((await post(`/api/transfers/${id}/sync`, admin)).body.data.status, "COMPLETED");
      assert.equal((await spool()).archiveReason, "TRANSFERRED");
      assert.equal((await spool(copyId)).archiveReason, null);
    });

    it("entsperrt nach einer Ablehnung", async () => {
      const id = await start({ connectionId: pairing.clientId }, admin);
      assert.equal((await post(`/api/transfers/incoming/${id}/reject`, admin)).status, 200);
      assert.equal((await post(`/api/transfers/${id}/sync`, admin)).body.data.status, "REJECTED");
      assert.equal((await spool()).transferId, null);
      assert.equal((await spool()).archiveReason, null);
    });

    it("holt ein Angebot des Gastgebers ab und meldet es zurueck", async () => {
      const id = await start({ connectionId: pairing.hostId }, admin);
      const offers = await get("/api/transfers/offers", admin);
      assert.deepEqual(offers.body.data.map((offer: { id: string }) => offer.id), [id]);
      // Waehrend die andere Seite einspielt, laesst sich nichts zurueckziehen
      await peer("post", `/${id}/claim`).send({});
      assert.equal((await post(`/api/transfers/${id}/cancel`, admin)).status, 409);
      const res = await post(`/api/transfers/offers/${pairing.clientId}/${id}/accept`, admin, { target: { inventoryId: target }, takePrinters: false });
      assert.equal(res.status, 200, JSON.stringify(res.body));
      assert.equal(res.body.data.skipped, 1, "dieselbe Datenbank: die Spule gibt es schon");
      assert.equal(await statusOf(id), "COMPLETED");
    });

    it("nimmt Fotos nur fuer Spulen einer angenommenen Uebergabe und nur Bilder an", async () => {
      await prisma.spool.update({ where: { id: spoolId }, data: { photoUrl: `/api/spools/${spoolId}/photo?v=1` } });
      const id = await start({ connectionId: pairing.clientId }, admin);
      const [copyId = ""] = await asForeign(id);
      const send = (spoolKey: string, body: Buffer) => peer("put", `/${id}/photos/${spoolKey}`).set("Content-Type", "image/png").send(body);
      assert.equal((await send(copyId, PNG)).status, 404, "noch nicht angenommen");
      await post(`/api/transfers/incoming/${id}/accept`, admin, { target: { inventoryId: target }, takePrinters: false });
      assert.equal((await send(secondId, PNG)).status, 404, "Spule gehoert nicht zur Uebergabe");
      assert.equal((await send(copyId, Buffer.from("<svg/>"))).status, 400);
      assert.equal((await send(copyId, PNG)).status, 200);
      assert.equal((await send(copyId, PNG)).status, 404, "ein vorhandenes Foto wird nicht ueberschrieben");
      assert.ok((await spool(copyId)).photoUrl);
    });
  });
});
