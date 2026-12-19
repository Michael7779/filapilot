import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { logger } from "../../src/logger.js";
import { prisma } from "../../src/prisma.js";
import { sendPasswordResetEmail } from "../../src/services/mailService.js";
import { emergencyPasswordReset } from "../../src/services/emergencyReset.js";
import { createLoggedInUser, resetInventoryData, TEST_PASSWORD } from "../helpers/fixtures.js";

describe("Passwort-Reset ohne Link im Protokoll und Notfall-Zuruecksetzen", () => {
  const app = createApp();

  before(async () => {
    await resetInventoryData();
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("schreibt ohne SMTP-Server weder den Link noch den Token ins Protokoll", async () => {
    const lines: string[] = [];
    const original = logger.warn.bind(logger);
    logger.warn = ((message: string, meta?: unknown) => {
      lines.push(`${message} ${JSON.stringify(meta)}`);
      return original(message, meta);
    }) as typeof logger.warn;
    try {
      await sendPasswordResetEmail("jemand@example.org", "streng-geheimer-token");
    } finally {
      logger.warn = original;
    }
    assert.ok(lines.length > 0, "es soll weiterhin ein Hinweis erscheinen");
    assert.ok(!lines.join("\n").includes("streng-geheimer-token"));
    assert.ok(!lines.join("\n").includes("passwort-zuruecksetzen?token"));
  });

  it("vergibt im Notfall ein neues Startpasswort, meldet ueberall ab und erzwingt den Wechsel", async () => {
    const chef = await createLoggedInUser(app, "notfallchef", "ADMIN");
    await prisma.user.update({ where: { id: chef.id }, data: { isSuperAdmin: true, resetToken: "x", resetTokenExpiresAt: new Date() } });

    const result = await emergencyPasswordReset();
    assert.equal(result.username, "notfallchef");
    assert.equal((await request(app).get("/api/users/me").set("Cookie", chef.cookie)).status, 401);
    const old = await request(app).post("/api/auth/login").send({ username: "notfallchef", password: TEST_PASSWORD });
    assert.equal(old.status, 401);
    const fresh = await request(app).post("/api/auth/login").send({ username: "notfallchef", password: result.password });
    assert.equal(fresh.status, 200);
    assert.equal(fresh.body.data.mustChangePassword, true);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: chef.id } });
    assert.equal(row.resetToken, null);
  });

  it("verlangt bei mehreren Super-Admins einen Benutzernamen und kennt unbekannte Namen nicht", async () => {
    const zweiter = await createLoggedInUser(app, "notfallzweiter", "ADMIN");
    await prisma.user.update({ where: { id: zweiter.id }, data: { isSuperAdmin: true } });
    await assert.rejects(emergencyPasswordReset(), /Benutzername/);
    await assert.rejects(emergencyPasswordReset("gibt-es-nicht"), /nicht gefunden/);
    assert.equal((await emergencyPasswordReset("notfallzweiter")).username, "notfallzweiter");
  });
});
