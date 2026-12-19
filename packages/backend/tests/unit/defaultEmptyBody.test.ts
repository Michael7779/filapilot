import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { defaultEmptyBody } from "../../src/middleware/requestEncoding.js";

describe("Anfrage ohne Inhalt", () => {
  it("gilt als leeres Objekt, vorhandener Inhalt bleibt unberuehrt", () => {
    for (const [given, expected] of [
      [undefined, {}],
      [{ a: 1 }, { a: 1 }]
    ]) {
      const req = { body: given } as Request;
      let called = false;
      defaultEmptyBody(req, {} as Response, () => (called = true));
      assert.deepEqual(req.body, expected);
      assert.ok(called);
    }
  });
});
