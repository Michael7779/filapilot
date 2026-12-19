import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { testPasswordHash } from "../helpers/passwords.js";
import { getDecryptedSmtpPassword } from "../../src/services/settingsService.js";

describe("Settings - Negativ-Tests", () => {
  const app = createApp();
  let adminCookie: string[] = [];

  before(async () => {
    await prisma.user.deleteMany();
    await prisma.user.create({
      data: {
        username: "normaluser",
        email: "normal2@example.test",
        passwordHash: await testPasswordHash("correct-horse-battery-staple"),
        role: "USER",
        mustChangePassword: false
      }
    });
    await prisma.user.create({
      data: {
        username: "settingsadmin",
        email: "settingsadmin@example.test",
        passwordHash: await testPasswordHash("correct-horse-battery-staple"),
        role: "ADMIN", isSuperAdmin: true,
        mustChangePassword: false
      }
    });

    const adminLogin = await request(app)
      .post("/api/auth/login")
      .send({ username: "settingsadmin", password: "correct-horse-battery-staple" });
    adminCookie = adminLogin.headers["set-cookie"];
  });

  after(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it("lehnt Aenderung der Einstellungen durch nicht-Admin ab (403)", async () => {
    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "normaluser", password: "correct-horse-battery-staple" });
    const cookie = login.headers["set-cookie"];

    const res = await request(app)
      .patch("/api/settings")
      .set("Cookie", cookie)
      .send({ photoUploadEnabled: false });

    assert.equal(res.status, 403);
  });

  it("lehnt manuellen Backup-Trigger durch nicht-Admin ab (403)", async () => {
    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "normaluser", password: "correct-horse-battery-staple" });
    const cookie = login.headers["set-cookie"];

    const res = await request(app).post("/api/settings/backup").set("Cookie", cookie);

    assert.equal(res.status, 403);
  });

  it("gibt das SMTP-Passwort nie an den Client zurueck, auch nicht dem Admin", async () => {
    await request(app)
      .patch("/api/settings")
      .set("Cookie", adminCookie)
      .send({
        smtp: {
          host: "smtp.example.test",
          port: 587,
          secure: true,
          username: "bot@example.test",
          fromAddress: "bot@example.test",
          password: "super-geheimes-smtp-passwort"
        }
      });

    const res = await request(app).get("/api/settings").set("Cookie", adminCookie);
    assert.equal(res.status, 200);
    assert.equal("password" in res.body.data.smtp, false);
    assert.equal(JSON.stringify(res.body).includes("super-geheimes-smtp-passwort"), false);
  });

  it("stuerzt nicht ab, wenn das SMTP-Passwort mit einem anderen SESSION_SECRET verschluesselt wurde", async () => {
    await prisma.settings.update({ where: { id: 1 }, data: { smtpPasswordEncrypted: "aaaa.bbbb.cccc" } });
    assert.equal(await getDecryptedSmtpPassword(), null);
  });

  it("validiert und speichert die Anzahl aufzubewahrender Sicherungen", async () => {
    const tooLow = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ backupRetentionCount: 0 });
    assert.equal(tooLow.status, 400);
    const ok = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ backupRetentionCount: 30 });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.backupRetentionCount, 30);
  });

  it("validiert und speichert die Aufbewahrung des Protokolls (0-120 Monate) und lehnt USER ab", async () => {
    for (const bad of [-1, 121, 1.5]) {
      const res = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ auditRetentionMonths: bad });
      assert.equal(res.status, 400, String(bad));
    }
    const ok = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ auditRetentionMonths: 6 });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.auditRetentionMonths, 6);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "normaluser", password: "correct-horse-battery-staple" });
    const denied = await request(app)
      .patch("/api/settings")
      .set("Cookie", login.headers["set-cookie"])
      .send({ auditRetentionMonths: 1 });
    assert.equal(denied.status, 403);
  });

  it("validiert das Intervall des automatischen Bambu-Abgleichs (nur feste Werte, mindestens 60 Minuten) und lehnt USER ab", async () => {
    for (const bad of [-5, 1, 59, 90, 10000, 60.5, "60"]) {
      const res = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ bambuAutoSyncMinutes: bad });
      assert.equal(res.status, 400, String(bad));
    }
    const ok = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ bambuAutoSyncMinutes: 360 });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.bambuAutoSyncMinutes, 360);
    await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ bambuAutoSyncMinutes: 0 });

    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "normaluser", password: "correct-horse-battery-staple" });
    const denied = await request(app)
      .patch("/api/settings")
      .set("Cookie", login.headers["set-cookie"])
      .send({ bambuAutoSyncMinutes: 60 });
    assert.equal(denied.status, 403);
  });

  it("validiert die Dauer der Anmeldung (nur feste Werte) und lehnt USER ab", async () => {
    for (const bad of [-5, 1, 10, 45, 100, 30.5, "30"]) {
      const res = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ sessionExpiryDays: bad });
      assert.equal(res.status, 400, String(bad));
    }
    const ok = await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ sessionExpiryDays: 14 });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.sessionExpiryDays, 14);
    await request(app).patch("/api/settings").set("Cookie", adminCookie).send({ sessionExpiryDays: 30 });

    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "normaluser", password: "correct-horse-battery-staple" });
    const denied = await request(app)
      .patch("/api/settings")
      .set("Cookie", login.headers["set-cookie"])
      .send({ sessionExpiryDays: 14 });
    assert.equal(denied.status, 403);
  });

  it("validiert den Standard-Hersteller (existierende ID, null zum Zuruecksetzen, 400 bei unbekannter ID) und lehnt USER ab", async () => {
    const manufacturer = await prisma.manufacturer.create({ data: { name: "Settings-Test-Hersteller" } });

    const unknown = await request(app)
      .patch("/api/settings")
      .set("Cookie", adminCookie)
      .send({ defaultManufacturerId: "00000000-0000-4000-8000-000000000000" });
    assert.equal(unknown.status, 400);

    const ok = await request(app)
      .patch("/api/settings")
      .set("Cookie", adminCookie)
      .send({ defaultManufacturerId: manufacturer.id });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data.defaultManufacturerId, manufacturer.id);

    const cleared = await request(app)
      .patch("/api/settings")
      .set("Cookie", adminCookie)
      .send({ defaultManufacturerId: null });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.data.defaultManufacturerId, null);

    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "normaluser", password: "correct-horse-battery-staple" });
    const denied = await request(app)
      .patch("/api/settings")
      .set("Cookie", login.headers["set-cookie"])
      .send({ defaultManufacturerId: manufacturer.id });
    assert.equal(denied.status, 403);

    await prisma.manufacturer.delete({ where: { id: manufacturer.id } });
  });

  it("lehnt den SMTP-Test ohne Login (401) und durch nicht-Admin (403) ab", async () => {
    assert.equal((await request(app).post("/api/settings/smtp-test")).status, 401);
    const login = await request(app)
      .post("/api/auth/login")
      .send({ username: "normaluser", password: "correct-horse-battery-staple" });
    const res = await request(app).post("/api/settings/smtp-test").set("Cookie", login.headers["set-cookie"]);
    assert.equal(res.status, 403);
  });

  it("meldet beim SMTP-Test den Fehler des Mailservers zurueck (unerreichbarer Server)", async () => {
    const res = await request(app).post("/api/settings/smtp-test").set("Cookie", adminCookie);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.ok, false);
    assert.equal(typeof res.body.data.message, "string");
  });

  it("legt Nutzer trotzdem an und zeigt das Start-Passwort, wenn der SMTP-Versand fehlschlaegt", async () => {
    // smtp.example.test aus dem Test davor ist nicht erreichbar -> sendMail wirft.
    const res = await request(app)
      .post("/api/users")
      .set("Cookie", adminCookie)
      .send({ username: "mailfehler", email: "mailfehler@example.test", role: "USER" });
    assert.equal(res.status, 201);
    assert.equal(typeof res.body.data.temporaryPassword, "string");
  });
});
