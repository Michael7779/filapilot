import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { env } from "../../src/env.js";
import { createLoginRateLimiter, loginRateKey } from "../../src/middleware/loginRateLimit.js";

function loginApp(limit: number) {
  const app = express();
  app.use(express.json());
  app.post("/login", createLoginRateLimiter(limit), (req, res) => {
    const ok = (req.body as { password?: string }).password === "richtig";
    res.status(ok ? 200 : 401).json({ ok });
  });
  return app;
}

describe("Begrenzung der Anmeldeversuche je Benutzername", () => {
  it("sperrt ein Konto nach zu vielen Fehlversuchen, egal von welcher Adresse (429)", async () => {
    const app = loginApp(2);
    const attempt = (ip: string, username: string) =>
      request(app).post("/login").set("X-Forwarded-For", ip).send({ username, password: "falsch" });
    assert.equal((await attempt("10.0.0.1", "maria")).status, 401);
    assert.equal((await attempt("10.0.0.2", "Maria")).status, 401);
    assert.equal((await attempt("10.0.0.3", " MARIA ")).status, 429);
    assert.equal((await attempt("10.0.0.3", "anna")).status, 401);
  });

  it("bildet den Zaehler je Name: gleich geschrieben, begrenzt lang, Unsinn gemeinsam", () => {
    assert.equal(loginRateKey({ username: "  MaRiA " }), "name:maria");
    assert.equal(loginRateKey({ username: "a".repeat(80) }), `name:${"a".repeat(64)}`);
    for (const body of [undefined, null, "maria", 7, {}, { username: 7 }, { username: null }]) {
      assert.equal(loginRateKey(body), "name:?", JSON.stringify(body));
    }
  });

  it("zaehlt erfolgreiche Anmeldungen nicht mit", async () => {
    const app = loginApp(1);
    for (let i = 0; i < 3; i++) {
      assert.equal((await request(app).post("/login").send({ username: "maria", password: "richtig" })).status, 200);
    }
  });

  it("vertraut nur noch der einen vorgeschalteten Stufe: ein gefaelschter Absender zaehlt nicht", async () => {
    assert.equal(env.TRUST_PROXY_HOPS, 1);
    const app = express();
    app.set("trust proxy", env.TRUST_PROXY_HOPS);
    app.get("/ip", (req, res) => {
      res.send(req.ip);
    });
    const res = await request(app).get("/ip").set("X-Forwarded-For", "203.0.113.9, 192.168.1.77");
    assert.equal(res.text, "192.168.1.77");
  });
});
