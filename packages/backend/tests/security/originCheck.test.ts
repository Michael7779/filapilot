import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/env.js";
import { isForeignOrigin } from "../../src/middleware/sameOrigin.js";
import { prisma } from "../../src/prisma.js";

// Das Sitzungs-Cookie gilt fuer den Servernamen, nicht fuer den Port: ein anderer Dienst auf derselben NAS koennte sonst
// im Namen eines angemeldeten Benutzers aendern.
describe("Aendernde Anfragen nur von der eigenen Oberflaeche", () => {
  const app = createApp();
  const login = () => request(app).post("/api/auth/login").set("Host", "nas.local:8080");

  after(async () => {
    await prisma.$disconnect();
  });

  it("weist fremde Herkunft ab (403), auch von einem anderen Port desselben Servers", async () => {
    for (const origin of ["http://nas.local:5000", "https://boese.example", "null"]) {
      const res = await login().set("Origin", origin).send({ username: "niemand", password: "falsch-falsch" });
      assert.equal(res.status, 403, origin);
      assert.equal(res.body.error.code, "FORBIDDEN");
    }
    for (const site of ["cross-site", "same-site"]) {
      const res = await login().set("Sec-Fetch-Site", site).send({ username: "niemand", password: "falsch-falsch" });
      assert.equal(res.status, 403, site);
    }
  });

  it("laesst die eigene Oberflaeche und Aufrufe ohne Browser durch", async () => {
    const cases: Record<string, string>[] = [
      { Origin: "http://nas.local:8080" },
      { Origin: env.FRONTEND_ORIGIN, "Sec-Fetch-Site": "same-site" },
      { "Sec-Fetch-Site": "same-origin", Origin: "https://andere-schreibweise.example" },
      {}
    ];
    for (const headers of cases) {
      const res = await login().set(headers).send({ username: "niemand", password: "falsch-falsch" });
      assert.equal(res.status, 401, JSON.stringify(headers));
    }
  });

  it("prueft lesende Anfragen nicht", async () => {
    const res = await request(app).get("/api/health").set("Origin", "https://boese.example");
    assert.equal(res.status, 200);
  });

  it("gilt genauso fuer den Verbindungsaufbau der Live-Anzeige", () => {
    assert.equal(isForeignOrigin({ host: "nas.local:8080", origin: "http://nas.local:5000" }), true);
    assert.equal(isForeignOrigin({ host: "nas.local:8080", origin: "http://nas.local:8080" }), false);
    assert.equal(isForeignOrigin({ host: "nas.local:8080" }), false);
  });
});
