import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Request, Response } from "express";
import { rejectUnusualEncoding } from "../../src/middleware/requestEncoding.js";

function check(encoding: string | undefined): unknown {
  let passed: unknown = "nicht aufgerufen";
  const req = { headers: encoding === undefined ? {} : { "content-encoding": encoding } } as Request;
  rejectUnusualEncoding(req, {} as Response, (err?: unknown) => (passed = err ?? null));
  return passed;
}

describe("Kodierung einer Anfrage", () => {
  it("laesst nur die ueblichen Verfahren durch, unabhaengig von Schreibweise und Leerzeichen", () => {
    for (const encoding of [undefined, "identity", "gzip", "deflate", " GZIP ", "Deflate"]) {
      assert.equal(check(encoding), null, String(encoding));
    }
  });

  it("weist Brotli, Zstandard, Verkettungen und Leeres ab", () => {
    for (const encoding of ["br", "zstd", "compress", "gzip, br", ""]) {
      const err = check(encoding);
      assert.ok(err instanceof Error && "code" in err && err.code === "VALIDATION_ERROR", encoding);
      assert.match(err.message, /Kodierung der Anfrage wird nicht unterstützt/);
    }
  });
});
