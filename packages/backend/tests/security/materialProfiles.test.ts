import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { DEFAULT_MATERIAL_PROFILES, materialProfileValuesSchema } from "@filapilot/shared";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

const defaultOf = (type: string) => {
  const found = DEFAULT_MATERIAL_PROFILES.find((entry) => entry.type === type);
  assert.ok(found, type);
  // Das Schema entfernt die Art und laesst nur die Werte uebrig
  return { type: found.type, values: materialProfileValuesSchema.parse(found) };
};

describe("Materialeigenschaften - Negativ-Tests", () => {
  const app = createApp();
  let admin: TestUser;
  let user: TestUser;
  let noFilament: TestUser;
  const url = (type: string): string => `/api/material-profiles/${encodeURIComponent(type)}`;
  const put = (who: TestUser | null, type: string, body: object) => {
    const req = request(app).put(url(type));
    return (who ? req.set("Cookie", who.cookie) : req).send(body);
  };
  const del = (who: TestUser | null, type: string) => {
    const req = request(app).delete(url(type));
    return who ? req.set("Cookie", who.cookie) : req;
  };
  const list = (who: TestUser | null) => {
    const req = request(app).get("/api/material-profiles");
    return who ? req.set("Cookie", who.cookie) : req;
  };

  before(async () => {
    await resetInventoryData();
    await prisma.materialProfile.deleteMany();
    admin = await createLoggedInUser(app, "profileadmin", "ADMIN");
    user = await createLoggedInUser(app, "profileuser");
    noFilament = await createLoggedInUser(app, "profilenofilament", "USER", { canUseFilament: false });
  });

  after(async () => {
    await prisma.materialProfile.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("lehnt anonyme Zugriffe ab (401)", async () => {
    const { values } = defaultOf("PLA");
    assert.equal((await list(null)).status, 401);
    assert.equal((await put(null, "PLA", values)).status, 401);
    assert.equal((await del(null, "PLA")).status, 401);
  });

  it("zeigt Nutzern ohne Freigabe der Filamentverwaltung nichts (403)", async () => {
    assert.equal((await list(noFilament)).status, 403);
  });

  it("laesst normale Nutzer lesen, aber nicht aendern oder zuruecksetzen (403) - und aendert dann nichts", async () => {
    const { values } = defaultOf("PLA");
    const read = await list(user);
    assert.equal(read.status, 200);
    assert.equal(read.body.data.length, DEFAULT_MATERIAL_PROFILES.length);
    assert.equal((await put(user, "PLA", { ...values, strength: 5, heatResistanceC: 200 })).status, 403);
    assert.equal((await del(user, "PLA")).status, 403);
    assert.equal(await prisma.materialProfile.count(), 0);
  });

  it("weist ungueltige Werte ab (400): Bewertung, Stufe, Temperaturen, Text, Typen der Felder", async () => {
    const { values } = defaultOf("PLA");
    const bad: object[] = [
      { strength: 9 },
      { strength: 0 },
      { drying: 5 },
      { nozzleMinC: 10 },
      { nozzleMinC: 300, nozzleMaxC: 200 },
      { bedMaxC: 999 },
      { enclosure: "ja" },
      { useCases: "x".repeat(500) },
      { heatResistanceC: 10 },
      { heatResistanceC: 999 },
      { heatResistanceC: 90.5 },
      { heatResistanceC: "90" }
    ];
    for (const change of bad) {
      assert.equal((await put(admin, "PLA", { ...values, ...change })).status, 400, JSON.stringify(change));
    }
    const missing = Object.fromEntries(Object.entries(values).filter(([key]) => key !== "strength"));
    assert.equal((await put(admin, "PLA", missing)).status, 400);
    assert.equal(await prisma.materialProfile.count(), 0);
  });

  it("weist ungueltige Bezeichnungen der Art ab (400), auch mit Markup oder Steuerzeichen", async () => {
    const { values } = defaultOf("PLA");
    for (const type of ["<script>alert(1)</script>", "PLA\nPETG", "a".repeat(80), "-x", ";drop"]) {
      assert.equal((await put(admin, type, values)).status, 400, JSON.stringify(type));
    }
    assert.equal(await prisma.materialProfile.count(), 0);
  });

  it("speichert Werte des Admins, ersetzt den Standard, kennt Gross-/Kleinschreibung nicht und schreibt ins Protokoll", async () => {
    const { values } = defaultOf("PLA");
    const first = await put(admin, "PLA", { ...values, strength: 5, heatResistanceC: 65, useCases: "Eigener Text" });
    assert.equal(first.status, 200);
    const pla = first.body.data.find((entry: { type: string }) => entry.type === "PLA");
    assert.deepEqual([pla.strength, pla.heatResistanceC, pla.useCases, pla.customized, pla.builtIn], [5, 65, "Eigener Text", true, true]);
    assert.equal((await put(admin, "pla", { ...values, strength: 4 })).status, 200);
    assert.equal(await prisma.materialProfile.count(), 1);
    const read = await list(user);
    assert.equal(read.body.data.find((entry: { type: string }) => entry.type === "PLA").strength, 4);
    const audit = await prisma.auditLog.findMany({ where: { area: "MATERIAL", username: "profileadmin" } });
    assert.ok(audit.some((entry) => entry.description.includes("PLA")));
  });

  it("legt eine weitere Art an; unbekannte Felder im Body werden ignoriert und kein Datenbankfeld durchgereicht", async () => {
    const { values } = defaultOf("PLA");
    const res = await put(admin, "Silk Spezial", { ...values, id: "x", typeKey: "evil", updatedAt: "2000-01-01" });
    assert.equal(res.status, 200);
    const added = res.body.data.find((entry: { type: string }) => entry.type === "Silk Spezial");
    assert.deepEqual([added.builtIn, added.customized], [false, true]);
    assert.equal(Object.hasOwn(added, "id"), false);
    assert.equal(Object.hasOwn(added, "typeKey"), false);
    const row = await prisma.materialProfile.findUniqueOrThrow({ where: { typeKey: "silk spezial" } });
    assert.notEqual(row.id, "x");
  });

  it("stellt mit Zuruecksetzen den Standard wieder her bzw. entfernt eine eigene Art; ohne eigene Werte 404", async () => {
    const reset = await del(admin, "PLA");
    assert.equal(reset.status, 200);
    const pla = reset.body.data.find((entry: { type: string }) => entry.type === "PLA");
    assert.deepEqual([pla.customized, pla.strength], [false, defaultOf("PLA").values.strength]);
    assert.equal((await del(admin, "PLA")).status, 404);
    const removed = await del(admin, "silk spezial");
    assert.equal(removed.status, 200);
    assert.equal(removed.body.data.some((entry: { type: string }) => entry.type === "Silk Spezial"), false);
    assert.equal(await prisma.materialProfile.count(), 0);
  });
});
