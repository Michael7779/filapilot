/* eslint-disable security/detect-non-literal-fs-filename -- Testdateien liegen in einem selbst angelegten temporaeren Ordner. */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/env.js";
import { prisma } from "../../src/prisma.js";
import { testPasswordHash } from "../helpers/passwords.js";

const PASSWORD = "correct-horse-battery-staple";
const TIMESTAMP = "2026-09-24T01-00-00-008Z";
const SMTP = { host: "mail.boese.test", port: 587, secure: false, username: "a", password: "b", fromAddress: "a@boese.test" };

// Ein gewoehnlicher Admin darf sich nicht zum Super-Admin machen koennen: weder ueber den Mailserver (Reset-Link abfangen) noch
// ueber Sicherungen (herunterladen, veraendern, einspielen).
describe("Sicherungen und Mailserver nur fuer Super-Admins", () => {
  const app = createApp();
  let admin = "";
  let boss = "";

  const login = async (username: string): Promise<string> =>
    String((await request(app).post("/api/auth/login").send({ username, password: PASSWORD })).headers["set-cookie"]);

  before(async () => {
    await prisma.user.deleteMany();
    await prisma.settings.deleteMany();
    const passwordHash = await testPasswordHash(PASSWORD);
    await prisma.user.create({ data: { username: "admin", email: "a@example.test", passwordHash, role: "ADMIN", mustChangePassword: false } });
    await prisma.user.create({
      data: { username: "boss", email: "b@example.test", passwordHash, role: "ADMIN", isSuperAdmin: true, mustChangePassword: false }
    });
    admin = await login("admin");
    boss = await login("boss");
    await fs.mkdir(env.BACKUP_FOLDER_PATH, { recursive: true });
    await fs.writeFile(path.join(env.BACKUP_FOLDER_PATH, `filapilot-db-${TIMESTAMP}.sql`), "-- dump");
  });

  after(async () => {
    await prisma.user.deleteMany();
    await prisma.settings.deleteMany();
    await prisma.$disconnect();
  });

  it("ein gewoehnlicher Admin kann keine Sicherung herunterladen, hochladen oder einspielen (403)", async () => {
    const calls = [
      request(app).get(`/api/settings/backups/${TIMESTAMP}/download`),
      request(app).post("/api/settings/backups/upload").set("Content-Type", "application/x-tar").send(Buffer.from("x")),
      request(app).post(`/api/settings/backups/${TIMESTAMP}/restore`).send({ confirmation: "WIEDERHERSTELLEN" })
    ];
    for (const call of calls) {
      assert.equal((await call.set("Cookie", admin)).status, 403);
    }
  });

  it("ein gewoehnlicher Admin kann weder Mailserver noch Sicherungs-Einstellungen aendern (403)", async () => {
    for (const body of [{ smtp: SMTP }, { smtp: null }, { backupEnabled: false }, { backupRetentionCount: 1 }, { backupFolderPath: env.BACKUP_FOLDER_PATH }]) {
      const res = await request(app).patch("/api/settings").set("Cookie", admin).send(body);
      assert.equal(res.status, 403, JSON.stringify(body));
    }
    assert.equal((await request(app).get("/api/settings").set("Cookie", admin)).body.data.smtp, null);
  });

  it("uebrige Einstellungen bleiben fuer jeden Admin, alles davon fuer den Super-Admin", async () => {
    assert.equal((await request(app).patch("/api/settings").set("Cookie", admin).send({ sessionExpiryDays: 14 })).status, 200);
    assert.equal((await request(app).patch("/api/settings").set("Cookie", boss).send({ smtp: SMTP, backupRetentionCount: 7 })).status, 200);
    // Kommt an der Rechtepruefung vorbei: erst das fehlende Bestaetigungswort wird bemaengelt.
    const restore = await request(app).post(`/api/settings/backups/${TIMESTAMP}/restore`).set("Cookie", boss).send({ confirmation: "nein" });
    assert.equal(restore.status, 400);
  });

  it("lehnt einen Sicherungsordner ausserhalb des eingebundenen Ordners ab (400), Unterordner gehen", async () => {
    for (const folder of ["/woanders", `${env.BACKUP_FOLDER_PATH}/../x`, `${env.BACKUP_FOLDER_PATH}-falsch`]) {
      const res = await request(app).patch("/api/settings").set("Cookie", boss).send({ backupFolderPath: folder });
      assert.equal(res.status, 400, folder);
    }
    const inside = path.join(env.BACKUP_FOLDER_PATH, "unterordner");
    assert.equal((await request(app).patch("/api/settings").set("Cookie", boss).send({ backupFolderPath: inside })).status, 200);
  });
});
