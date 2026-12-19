import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { env } from "../../src/env.js";
import { isForeignOrigin, requireSameOrigin } from "../../src/middleware/sameOrigin.js";

const OWN = { host: "nas.local:8080" };

describe("Herkunft einer Anfrage", () => {
  it("laesst die eigene Adresse, die eingestellte Adresse und Aufrufe ohne Browser zu", () => {
    for (const headers of [
      {},
      OWN,
      { ...OWN, origin: "http://nas.local:8080" },
      { ...OWN, origin: env.FRONTEND_ORIGIN },
      { ...OWN, origin: env.FRONTEND_ORIGIN, "sec-fetch-site": "cross-site" },
      { ...OWN, origin: "https://andere.example", "sec-fetch-site": "same-origin" },
      { ...OWN, "sec-fetch-site": "none" }
    ]) {
      assert.equal(isForeignOrigin(headers), false, JSON.stringify(headers));
    }
  });

  it("erkennt fremde Seiten, andere Ports und unlesbare Herkunft", () => {
    for (const headers of [
      { ...OWN, origin: "http://nas.local:5000" },
      { ...OWN, origin: "https://boese.example" },
      { ...OWN, origin: "null" },
      { ...OWN, "sec-fetch-site": "cross-site" },
      { ...OWN, "sec-fetch-site": "same-site" },
      { ...OWN, origin: "http://nas.local:8080", "sec-fetch-site": "same-site" }
    ]) {
      assert.equal(isForeignOrigin(headers), true, JSON.stringify(headers));
    }
  });

  it("sperrt nur aendernde Aufrufe von fremder Herkunft", () => {
    const run = (method: string, origin: string): unknown => {
      let passed: unknown = "nicht aufgerufen";
      const req = { method, headers: { ...OWN, origin } } as unknown as Request;
      requireSameOrigin(req, {} as Response, (err?: unknown) => (passed = err ?? null));
      return passed;
    };
    for (const method of ["GET", "HEAD", "OPTIONS"]) {
      assert.equal(run(method, "https://boese.example"), null, method);
    }
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const err = run(method, "https://boese.example");
      assert.ok(err instanceof Error && "code" in err && err.code === "FORBIDDEN", method);
      assert.match(err.message, /nicht von der FilaPilot-Oberfläche/);
      assert.equal(run(method, "http://nas.local:8080"), null, method);
    }
  });
});
