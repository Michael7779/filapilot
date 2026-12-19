import { describe, it, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createPasswordResetToken } from "../../src/services/passwordResetService.js";
import { testPasswordHash } from "../helpers/passwords.js";

const PASSWORD = "correct-horse-battery-staple";
const NEW_PASSWORD = "neues-langes-passwort";

describe("Passwortwechsel beendet andere Sitzungen", () => {
  const app = createApp();
  let userId = "";

  const login = async (): Promise<string> => {
    const res = await request(app).post("/api/auth/login").send({ username: "wechsler", password: PASSWORD });
    assert.equal(res.status, 200);
    return String(res.headers["set-cookie"]);
  };
  const me = async (cookie: string): Promise<number> => (await request(app).get("/api/users/me").set("Cookie", cookie)).status;

  beforeEach(async () => {
    await prisma.user.deleteMany();
    const user = await prisma.user.create({
      data: {
        username: "wechsler",
        email: "wechsler@example.test",
        passwordHash: await testPasswordHash(PASSWORD),
        role: "USER",
        mustChangePassword: false
      }
    });
    userId = user.id;
  });

  after(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  });

  it("nach 'Passwort aendern' gilt nur noch die eigene Sitzung, die andere bekommt 401", async () => {
    const attacker = await login();
    const own = await login();
    const res = await request(app)
      .post("/api/auth/change-password")
      .set("Cookie", own)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    assert.equal(res.status, 200);
    assert.equal(await me(own), 200);
    assert.equal(await me(attacker), 401);
  });

  it("nach dem Zuruecksetzen per Link bekommt jede alte Sitzung 401", async () => {
    const attacker = await login();
    const token = await createPasswordResetToken(userId);
    const res = await request(app).post("/api/auth/reset-password").send({ token, newPassword: NEW_PASSWORD });
    assert.equal(res.status, 200);
    assert.equal(await me(attacker), 401);
  });

  it("ein Passwortwechsel macht einen noch offenen Reset-Link ungueltig", async () => {
    const own = await login();
    const token = await createPasswordResetToken(userId);
    await request(app)
      .post("/api/auth/change-password")
      .set("Cookie", own)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    const res = await request(app).post("/api/auth/reset-password").send({ token, newPassword: "drittes-langes-passwort" });
    assert.equal(res.status, 401);
  });
});
