import type { Express } from "express";
import type { Server } from "node:http";
import request from "supertest";
import type { PeerGrantsInput } from "@filapilot/shared";
import { prisma } from "../../src/prisma.js";
import type { TestUser } from "./fixtures.js";

// In den Tests ist dieselbe Instanz Gastgeber und Mitnutzer: sie verbindet sich ueber echtes HTTP mit sich selbst. Dadurch laufen
// Einladung, Weiterleitung und Freigaben genau wie zwischen zwei Installationen.
export function listen(app: Express): Promise<{ server: Server; url: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, url: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}` });
    });
  });
}

export function close(server: Server | undefined): Promise<void> {
  return new Promise((resolve) => {
    if (!server) {
      resolve();
      return;
    }
    server.closeAllConnections();
    server.close(() => resolve());
  });
}

export async function resetPeerData(): Promise<void> {
  await prisma.transfer.deleteMany();
  await prisma.peerConnection.deleteMany();
}

export interface Pairing {
  hostId: string;
  clientId: string;
  // Schluessel, mit dem sich die Gegenstelle ausweist (nur fuer direkte Aufrufe in Tests)
  token: string;
}

// Einladung beim Gastgeber erzeugen und bei der anderen Seite einloesen.
export async function pair(app: Express, admin: TestUser, url: string, hostName = "Werkstatt Nord", clientName = "Zuhause Sued"): Promise<Pairing> {
  const invite = await request(app).post("/api/connections/invites").set("Cookie", admin.cookie).send({ name: clientName, publicUrl: url });
  if (invite.status !== 201) {
    throw new Error(`Einladung fehlgeschlagen: ${invite.status} ${JSON.stringify(invite.body)}`);
  }
  const joined = await request(app).post("/api/connections/join").set("Cookie", admin.cookie).send({ code: invite.body.data.code, name: hostName });
  if (joined.status !== 201) {
    throw new Error(`Verbinden fehlgeschlagen: ${joined.status} ${JSON.stringify(joined.body)}`);
  }
  const { decryptSecret } = await import("../../src/lib/secretCrypto.js");
  const row = await prisma.peerConnection.findUniqueOrThrow({ where: { id: joined.body.data.id } });
  return { hostId: invite.body.data.connection.id, clientId: row.id, token: decryptSecret(row.tokenEncrypted ?? "") };
}

export async function allowUsers(app: Express, admin: TestUser, pairing: Pairing, users: TestUser[]): Promise<void> {
  const res = await request(app)
    .put(`/api/connections/${pairing.clientId}/users`)
    .set("Cookie", admin.cookie)
    .send({ userIds: users.map((user) => user.id) });
  if (res.status !== 200) {
    throw new Error(`Konten freischalten fehlgeschlagen: ${res.status} ${JSON.stringify(res.body)}`);
  }
}

export function noGrants(overrides: Partial<PeerGrantsInput> = {}): PeerGrantsInput {
  return {
    inventories: [],
    printers: false,
    camera: false,
    light: false,
    filamentOrder: false,
    filamentOrderManage: false,
    sizzleOrder: false,
    accountUserId: null,
    ...overrides
  };
}

export async function grant(app: Express, admin: TestUser, pairing: Pairing, remoteUser: TestUser, grants: Partial<PeerGrantsInput>): Promise<void> {
  const person = await prisma.peerPerson.findFirstOrThrow({ where: { connectionId: pairing.hostId, remoteUserId: remoteUser.id } });
  const res = await request(app).put(`/api/connections/${pairing.hostId}/persons/${person.id}`).set("Cookie", admin.cookie).send(noGrants(grants));
  if (res.status !== 200) {
    throw new Error(`Freigabe fehlgeschlagen: ${res.status} ${JSON.stringify(res.body)}`);
  }
}
