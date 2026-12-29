import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createInventoryWithMembers, createLoggedInUser, createPrinterIn, createSpoolIn, resetInventoryData, TEST_PASSWORD, type TestUser } from "../helpers/fixtures.js";
import { allowUsers, close, grant, listen, noGrants, pair, resetPeerData, type Pairing } from "../helpers/peerSetup.js";

// Verbindungen zwischen Installationen: wer darf sie anlegen, und was darf die Gegenseite - alles Uebrige ist verboten.
describe("Verbundene Installationen - Negativ-Tests", () => {
  const app = createApp();
  let server: Server;
  let url = "";
  let admin: TestUser;
  let member: TestUser;
  let anna: TestUser;
  let bert: TestUser;
  let pairing: Pairing;
  let sharedId = "";
  let privateId = "";
  let sharedSpool = "";
  let privateSpool = "";
  let printerId = "";
  let serialNumber = "";

  type Method = "get" | "post" | "put" | "patch" | "delete";
  // Aufruf der Gegenstelle im Namen einer Person, direkt beim Gastgeber
  const peer = (method: Method, path: string, person: TestUser = anna, body: object = {}, token: string = pairing.token) =>
    request(app)[method](`/api/peer/v1/as/${person.id}${path}`).set("Authorization", `Bearer ${token}`).send(body);
  // Aufruf einer eigenen Person ueber die eigene Installation
  const remote = (method: Method, path: string, user: TestUser | null, body: object = {}) => {
    const req = request(app)[method](`/api/remote/${pairing.clientId}${path}`);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };
  const local = (method: Method, path: string, user: TestUser | null, body: object = {}) => {
    const req = request(app)[method](path);
    return (user ? req.set("Cookie", user.cookie) : req).send(body);
  };

  before(async () => {
    await resetPeerData();
    await resetInventoryData();
    ({ server, url } = await listen(app));
    admin = await createLoggedInUser(app, "peeradmin", "ADMIN");
    member = await createLoggedInUser(app, "peermember");
    anna = await createLoggedInUser(app, "anna");
    bert = await createLoggedInUser(app, "bert");
    sharedId = (await createInventoryWithMembers("Werkstatt", [{ userId: member.id, role: "OWNER" }])).id;
    privateId = (await createInventoryWithMembers("Privat", [{ userId: member.id, role: "OWNER" }])).id;
    sharedSpool = (await createSpoolIn(sharedId, "Rot")).id;
    privateSpool = (await createSpoolIn(privateId, "Geheimblau")).id;
    const printer = await createPrinterIn(sharedId, "P1S");
    printerId = printer.id;
    serialNumber = (await prisma.printer.findUniqueOrThrow({ where: { id: printerId } })).serialNumber;
    await prisma.printer.update({ where: { id: printerId }, data: { connectionMode: "LOCAL", ipAddress: "192.168.5.77", accessCode: "12345678" } });
    pairing = await pair(app, admin, url);
    await allowUsers(app, admin, pairing, [anna]);
  });

  after(async () => {
    await close(server);
    await resetPeerData();
    await resetInventoryData();
  });

  it("laesst nur Admins Verbindungen sehen und verwalten", async () => {
    for (const [method, path] of [
      ["get", "/api/connections"],
      ["post", "/api/connections/invites"],
      ["post", "/api/connections/join"],
      ["delete", `/api/connections/${pairing.hostId}`],
      ["put", `/api/connections/${pairing.clientId}/users`]
    ] as const) {
      assert.equal((await local(method, path, null)).status, 401, `${method} ${path} anonym`);
      assert.equal((await local(method, path, member)).status, 403, `${method} ${path} ohne Admin`);
    }
  });

  it("nimmt als eigene Adresse nur HTTPS oder das private Netz", async () => {
    for (const publicUrl of ["http://example.org", "ftp://192.168.1.2", "https://name:pw@example.org", "https://example.org/pfad"]) {
      const res = await local("post", "/api/connections/invites", admin, { name: "X", publicUrl });
      assert.equal(res.status, 400, publicUrl);
    }
  });

  it("loest eine Einladung nur einmal und nur innerhalb der Frist ein", async () => {
    const invite = await local("post", "/api/connections/invites", admin, { name: "Einmal", publicUrl: url });
    const code = invite.body.data.code as string;
    assert.equal((await local("post", "/api/connections/join", admin, { code: "FP1.kaputtkaputt", name: "A" })).status, 400);
    assert.equal((await local("post", "/api/connections/join", admin, { code, name: "A" })).status, 201);
    assert.equal((await local("post", "/api/connections/join", admin, { code, name: "B" })).status, 409);

    const expired = await local("post", "/api/connections/invites", admin, { name: "Spaet", publicUrl: url });
    await prisma.peerConnection.update({ where: { id: expired.body.data.connection.id }, data: { inviteExpiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await local("post", "/api/connections/join", admin, { code: expired.body.data.code, name: "C" })).status, 409);
    await prisma.peerConnection.deleteMany({ where: { name: { in: ["Einmal", "A", "Spaet"] } } });
  });

  it("speichert Schluessel nie im Klartext und gibt sie nie heraus", async () => {
    const host = await prisma.peerConnection.findUniqueOrThrow({ where: { id: pairing.hostId } });
    const client = await prisma.peerConnection.findUniqueOrThrow({ where: { id: pairing.clientId } });
    assert.ok(!JSON.stringify(host).includes(pairing.token));
    assert.ok(!JSON.stringify(client).includes(pairing.token));
    const list = await local("get", "/api/connections", admin);
    assert.ok(!JSON.stringify(list.body).includes(pairing.token));
    assert.ok(!/tokenHash|tokenEncrypted|inviteHash/.test(JSON.stringify(list.body)));
  });

  it("antwortet ohne gueltigen Schluessel mit 401, auch mit Sitzungs-Cookie", async () => {
    assert.equal((await request(app).get(`/api/peer/v1/as/${anna.id}/inventories`)).status, 401);
    assert.equal((await request(app).get(`/api/peer/v1/as/${anna.id}/inventories`).set("Cookie", admin.cookie)).status, 401);
    assert.equal((await peer("get", "/inventories", anna, {}, "falscher-schluessel-falscher-schluessel")).status, 401);
    assert.equal((await request(app).put("/api/peer/v1/persons").send({ persons: [] })).status, 401);
  });

  it("zeigt ohne Freigabe nichts und lehnt nicht freigeschaltete Personen ab", async () => {
    const res = await peer("get", "/inventories");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, []);
    assert.equal((await peer("get", "/spools?inventoryId=all")).status, 403);
    assert.equal((await peer("get", "/inventories", bert)).status, 403);
    assert.equal((await remote("get", "/inventories", bert)).status, 404);
    assert.equal((await remote("get", "/inventories", null)).status, 401);
  });

  it("zeigt nur das freigegebene Lager", async () => {
    await grant(app, admin, pairing, anna, { inventories: [{ inventoryId: sharedId, role: "VIEWER" }] });
    const res = await remote("get", "/inventories", anna);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.map((entry: { name: string; role: string }) => [entry.name, entry.role]), [["Werkstatt", "VIEWER"]]);
    assert.equal((await remote("get", `/spools?inventoryId=${privateId}`, anna)).status, 404);
    assert.equal((await remote("get", `/spools/${privateSpool}`, anna)).status, 404);
    const all = await remote("get", "/spools?inventoryId=all", anna);
    assert.deepEqual(all.body.data.map((spool: { colorName: string }) => spool.colorName), ["Rot"]);
    assert.ok(!JSON.stringify((await remote("get", "/spools/export?inventoryId=all&format=json", anna)).body ?? "").includes("Geheimblau"));
  });

  it("laesst Betrachter nichts aendern", async () => {
    assert.equal((await remote("patch", `/spools/${sharedSpool}`, anna, { colorName: "Gruen" })).status, 403);
    assert.equal((await remote("delete", `/spools/${sharedSpool}`, anna)).status, 403);
    assert.equal((await remote("post", `/spools/${sharedSpool}/weigh`, anna, { measuredWeightG: 500 })).status, 403);
  });

  it("verbietet alles, was nicht ausdruecklich erlaubt ist - auch mit Bearbeiter-Rechten", async () => {
    await grant(app, admin, pairing, anna, { inventories: [{ inventoryId: sharedId, role: "EDITOR" }], printers: true, camera: true, light: true });
    const forbidden: [Method, string][] = [
      ["post", "/inventories"],
      ["patch", `/inventories/${sharedId}`],
      ["delete", `/inventories/${sharedId}`],
      ["get", `/inventories/${sharedId}/members`],
      ["get", `/inventories/${sharedId}/audit-log`],
      ["get", `/inventories/${sharedId}/bambu-import`],
      ["post", "/manufacturers"],
      ["post", "/materials"],
      ["post", "/custom-field-definitions"],
      ["get", "/users"],
      ["get", "/users/me"],
      ["get", "/settings"],
      ["get", "/audit-log"],
      ["get", "/connections"],
      ["post", "/auth/login"],
      ["post", "/printers"],
      ["patch", `/printers/${printerId}`],
      ["delete", `/printers/${printerId}`],
      ["put", `/printers/${printerId}/shares`],
      ["put", `/printers/${printerId}/camera`],
      ["delete", "/wishlist/all"],
      ["post", "/wishlist/stock"],
      ["post", "/sizzle/products/refresh"],
      ["get", "/peer/v1/as/x/inventories"],
      ["get", "/remote"]
    ];
    for (const [method, path] of forbidden) {
      assert.equal((await peer(method, path)).status, 404, `${method} ${path}`);
    }
    assert.equal(await prisma.inventory.count(), 2);
  });

  it("laesst sich nicht mit verschachtelten oder kodierten Pfaden ueberlisten", async () => {
    for (const path of ["/spools/../users", "/spools/%2e%2e/users", "//users", "/spools/%2Fusers"]) {
      const res = await peer("get", path);
      assert.ok([400, 404].includes(res.status), `${path}: ${res.status}`);
      assert.ok(!JSON.stringify(res.body).includes("peeradmin"), path);
    }
    for (const path of ["/spools/../users", "/%2e%2e/connections"]) {
      const res = await remote("get", path, anna);
      assert.ok(!JSON.stringify(res.body).includes("peeradmin"), path);
    }
  });

  it("verraet Gaesten weder Drucker-Adresse noch Seriennummer", async () => {
    const res = await remote("get", `/printers?inventoryId=${sharedId}`, anna);
    assert.equal(res.status, 200);
    assert.equal(res.body.data[0].ipAddress, null);
    assert.equal(res.body.data[0].serialNumber, "");
    assert.ok(!JSON.stringify(res.body).includes("192.168.5.77"));
    assert.ok(!JSON.stringify(res.body).includes(serialNumber));
  });

  it("sperrt Drucker, Kamera und Licht ohne eigene Freigabe", async () => {
    await grant(app, admin, pairing, anna, { inventories: [{ inventoryId: sharedId, role: "EDITOR" }] });
    assert.equal((await remote("get", `/printers?inventoryId=${sharedId}`, anna)).status, 403);
    assert.equal((await remote("get", `/printers/${printerId}/ams-slots`, anna)).status, 403);
    await grant(app, admin, pairing, anna, { inventories: [{ inventoryId: sharedId, role: "EDITOR" }], printers: true });
    assert.equal((await remote("get", `/printers/${printerId}/camera/frame`, anna)).status, 403);
    assert.equal((await remote("post", `/printers/${printerId}/light`, anna, { on: true })).status, 403);
    // Ohne Kamera-Freigabe zeigt die Karte drueben gar kein Kamerafeld
    await prisma.printer.update({ where: { id: printerId }, data: { cameraIpAddress: "192.168.5.78", accessCode: "12345678" } });
    assert.equal((await remote("get", `/printers?inventoryId=${sharedId}`, anna)).body.data[0].hasCamera, false);
    await grant(app, admin, pairing, anna, { inventories: [{ inventoryId: sharedId, role: "EDITOR" }], printers: true, camera: true });
    assert.equal((await remote("get", `/printers?inventoryId=${sharedId}`, anna)).body.data[0].hasCamera, true);
  });

  it("laesst ein Gastkonto sich nicht anmelden und nirgends als Konto auftauchen", async () => {
    const guest = await prisma.user.findFirstOrThrow({ where: { isGuest: true } });
    assert.match(guest.username, /^anna \(Zuhause Sued\)$/);
    for (const password of ["!", TEST_PASSWORD]) {
      assert.equal((await request(app).post("/api/auth/login").send({ username: guest.username, password })).status, 401);
    }
    await request(app).post("/api/auth/request-password-reset").send({ email: guest.email });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: guest.id } })).resetToken, null);
    const users = await local("get", "/api/users", admin);
    assert.ok(!users.body.data.some((user: { id: string }) => user.id === guest.id));
    assert.equal((await local("patch", `/api/users/${guest.id}`, admin, { role: "ADMIN" })).status, 404);
    assert.equal((await local("post", `/api/users/${guest.id}/reset-password`, admin)).status, 404);
    assert.equal((await local("delete", `/api/users/${guest.id}`, admin)).status, 404);
    const candidates = await local("get", `/api/inventories/${privateId}/member-candidates`, admin);
    assert.ok(!candidates.body.data.some((entry: { id: string }) => entry.id === guest.id));
    assert.equal((await local("post", `/api/inventories/${privateId}/members`, admin, { userId: guest.id, role: "OWNER" })).status, 404);
    assert.equal((await local("patch", `/api/inventories/${sharedId}/members/${guest.id}`, admin, { role: "OWNER" })).status, 404);
    const people = await local("get", "/api/wishlist/people", member);
    assert.ok(!people.body.data.some((entry: { id: string }) => entry.id === guest.id));
  });

  it("vergibt keine Besitzer-Rolle und keine Freigabe fuer unbekannte Lager", async () => {
    const person = await prisma.peerPerson.findFirstOrThrow({ where: { connectionId: pairing.hostId } });
    const path = `/api/connections/${pairing.hostId}/persons/${person.id}`;
    const owner = { ...noGrants(), inventories: [{ inventoryId: sharedId, role: "OWNER" }] };
    assert.equal((await local("put", path, admin, owner)).status, 400);
    const unknown = noGrants({ inventories: [{ inventoryId: anna.id, role: "VIEWER" }] });
    assert.equal((await local("put", path, admin, unknown)).status, 400);
    assert.equal((await local("put", `/api/connections/${pairing.clientId}/persons/${person.id}`, admin, noGrants())).status, 404);
  });

  it("schreibt Aenderungen von Gaesten mit Namen und Installation ins Protokoll", async () => {
    await grant(app, admin, pairing, anna, { inventories: [{ inventoryId: sharedId, role: "EDITOR" }] });
    const res = await remote("patch", `/spools/${sharedSpool}`, anna, { note: "von drueben" });
    assert.equal(res.status, 200);
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { entityId: sharedSpool }, orderBy: { createdAt: "desc" } });
    assert.equal(entry.username, "anna (Zuhause Sued)");
  });

  it("beendet den Zugriff sofort, wenn die Verbindung angehalten oder die Person entfernt wird", async () => {
    await local("patch", `/api/connections/${pairing.hostId}`, admin, { enabled: false });
    assert.equal((await peer("get", "/inventories")).status, 401);
    const refused = await remote("get", "/inventories", anna);
    assert.equal(refused.status, 403, "die eigene Oberflaeche darf nicht auf die Anmeldung zurueckfallen");
    await local("patch", `/api/connections/${pairing.hostId}`, admin, { enabled: true });
    assert.equal((await peer("get", "/inventories")).status, 200);

    await allowUsers(app, admin, pairing, []);
    assert.equal((await peer("get", "/inventories")).status, 403);
    assert.equal(await prisma.inventoryMember.count({ where: { user: { isGuest: true } } }), 0, "Freigaben werden mit entfernt");
  });

  it("entfernt mit der Verbindung auch die Gastkonten", async () => {
    await allowUsers(app, admin, pairing, [anna]);
    assert.equal((await local("delete", `/api/connections/${pairing.hostId}`, admin)).status, 200);
    assert.equal((await peer("get", "/inventories")).status, 401);
    assert.equal(await prisma.user.count({ where: { isGuest: true } }), 0);
  });
});
