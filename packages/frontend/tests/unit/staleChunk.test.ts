import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { reloadOnceForStaleChunk } from "../../src/lib/staleChunk.js";

// Nach einem Update gibt es die alten Teil-Dateien nicht mehr: eine noch offene Seite laedt dann einmal neu.
describe("Nachladen einer Seite nach einem Update", () => {
  function fakes(now: number) {
    const values = new Map<string, string>();
    let reloads = 0;
    return {
      deps: {
        read: (key: string) => values.get(key) ?? null,
        write: (key: string, value: string) => {
          values.set(key, value);
        },
        reload: () => {
          reloads += 1;
        },
        now: () => now
      },
      reloads: () => reloads
    };
  }

  it("laedt einmal neu und gerat nicht in eine Schleife", () => {
    const fake = fakes(1_000_000);
    assert.equal(reloadOnceForStaleChunk(fake.deps), true);
    assert.equal(reloadOnceForStaleChunk(fake.deps), false);
    assert.equal(fake.reloads(), 1);
  });

  it("laedt nach einer spaeteren weiteren Aktualisierung wieder neu", () => {
    let now = 1_000_000;
    const fake = fakes(now);
    reloadOnceForStaleChunk(fake.deps);
    const later = { ...fake.deps, now: () => (now += 120_000) };
    assert.equal(reloadOnceForStaleChunk(later), true);
    assert.equal(fake.reloads(), 2);
  });
});
