import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { claimPendingPrompt, isNewSync, notePendingPrompted } from "../../src/lib/pendingSpoolPrompt.js";
import { watchWhileVisible } from "../../src/lib/watchWhileVisible.js";

// Jeder Test nutzt ein eigenes Lager, weil der Merker bis zum naechsten Laden der Seite gilt.
describe("claimPendingPrompt", () => {
  it("fragt beim ersten Mal, sobald eine Entscheidung offen ist", () => {
    assert.equal(claimPendingPrompt("a", 1, false), true);
  });

  it("fragt nicht, wenn nichts offen ist", () => {
    assert.equal(claimPendingPrompt("b", 0, false), false);
  });

  it("fragt nach 'Spaeter entscheiden' nicht erneut, solange nichts dazukommt", () => {
    assert.equal(claimPendingPrompt("c", 1, false), true);
    assert.equal(claimPendingPrompt("c", 1, false), false);
  });

  it("fragt wieder, wenn eine weitere Spule dazukommt", () => {
    assert.equal(claimPendingPrompt("d", 1, false), true);
    assert.equal(claimPendingPrompt("d", 2, false), true);
  });

  it("fragt wieder, wenn nach einer beantworteten Frage eine neue Spule kommt", () => {
    assert.equal(claimPendingPrompt("e", 1, false), true);
    assert.equal(claimPendingPrompt("e", 0, false), false);
    assert.equal(claimPendingPrompt("e", 1, false), true);
  });

  it("wartet, solange ein anderes Fenster offen ist, und fragt danach", () => {
    assert.equal(claimPendingPrompt("f", 1, true), false);
    assert.equal(claimPendingPrompt("f", 1, false), true);
  });

  it("fragt nicht von selbst, wenn das Fenster schon nach einem Abgleich von Hand gezeigt wurde", () => {
    notePendingPrompted("g", 1);
    assert.equal(claimPendingPrompt("g", 1, false), false);
  });

  it("merkt sich die Antwort je Lager", () => {
    notePendingPrompted("h", 1);
    assert.equal(claimPendingPrompt("i", 1, false), true);
  });
});

describe("isNewSync", () => {
  const before = { inventoryId: "a", lastSyncAt: "2026-12-24T10:00:00.000Z" };

  it("erkennt einen neuen Abgleich desselben Lagers", () => {
    assert.equal(isNewSync(before, { inventoryId: "a", lastSyncAt: "2026-12-24T11:00:00.000Z" }), true);
  });

  it("meldet beim ersten Stand, beim selben Stand und beim Lagerwechsel nichts", () => {
    assert.equal(isNewSync(null, before), false);
    assert.equal(isNewSync(before, { ...before }), false);
    assert.equal(isNewSync(before, { inventoryId: "b", lastSyncAt: "2026-12-24T11:00:00.000Z" }), false);
  });
});

function fakePage(state: DocumentVisibilityState) {
  const listeners = new Set<() => void>();
  return {
    visibilityState: state,
    addEventListener: (_type: "visibilitychange", listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: "visibilitychange", listener: () => void) => {
      listeners.delete(listener);
    },
    show() {
      this.visibilityState = "visible";
      listeners.forEach((listener) => listener());
    },
    listeners
  };
}

describe("watchWhileVisible", () => {
  it("prueft im Takt, solange die Seite sichtbar ist, und hoert beim Abmelden auf", () => {
    mock.timers.enable({ apis: ["setInterval"] });
    const page = fakePage("visible");
    let checks = 0;
    const stop = watchWhileVisible(() => (checks += 1), 60_000, page);
    mock.timers.tick(120_000);
    assert.equal(checks, 2);
    stop();
    mock.timers.tick(120_000);
    assert.equal(checks, 2);
    assert.equal(page.listeners.size, 0);
    mock.timers.reset();
  });

  it("fragt im Hintergrund nicht nach, aber sofort bei der Rueckkehr", () => {
    mock.timers.enable({ apis: ["setInterval"] });
    const page = fakePage("hidden");
    let checks = 0;
    const stop = watchWhileVisible(() => (checks += 1), 60_000, page);
    mock.timers.tick(120_000);
    assert.equal(checks, 0);
    page.show();
    assert.equal(checks, 1);
    stop();
    mock.timers.reset();
  });
});
