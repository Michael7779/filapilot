import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ACCESS_CODE_PREFIX, protectAccessCode, revealAccessCode } from "../../src/lib/printerSecret.js";

describe("Access-Code eines Druckers", () => {
  it("wird gekennzeichnet und verschluesselt abgelegt und laesst sich zuruecklesen", () => {
    const stored = protectAccessCode("12345678");
    assert.ok(stored);
    assert.equal(ACCESS_CODE_PREFIX, "enc:v1:");
    assert.ok(stored.startsWith(ACCESS_CODE_PREFIX));
    assert.ok(!stored.includes("12345678"));
    assert.equal(revealAccessCode(stored), "12345678");
  });

  it("behandelt fehlende Codes und Klartext aus frueheren Versionen", () => {
    assert.equal(protectAccessCode(null), null);
    assert.equal(revealAccessCode(null), null);
    assert.equal(revealAccessCode("altklar1"), "altklar1");
  });

  it("liefert nichts, wenn sich der gespeicherte Wert nicht entschluesseln laesst", () => {
    assert.equal(revealAccessCode(`${ACCESS_CODE_PREFIX}kein-gueltiger-wert`), null);
  });
});
