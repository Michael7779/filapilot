import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { PrinterLiveStatus } from "@filapilot/shared";
import { showSetupGuide } from "../../src/lib/showSetupGuide.js";

const printers = [{ id: "a" }, { id: "b" }];
const status = (printerId: string, connected: boolean): PrinterLiveStatus => ({
  printerId,
  connected,
  printing: false,
  printState: "unknown",
  currentJobName: null,
  progressPercent: null,
  remainingSeconds: null,
  amsSlots: []
});

describe("Verbindungs-Anleitung auf der Drucker-Seite", () => {
  it("erscheint ohne Drucker und solange keiner verbunden ist", () => {
    assert.equal(showSetupGuide([], {}), true);
    assert.equal(showSetupGuide(printers, {}), true);
    assert.equal(showSetupGuide(printers, { a: status("a", false) }), true);
  });

  it("verschwindet, sobald einer der angezeigten Drucker verbunden ist", () => {
    assert.equal(showSetupGuide(printers, { a: status("a", false), b: status("b", true) }), false);
  });

  it("beachtet keinen Status von Druckern, die nicht (mehr) angezeigt werden", () => {
    assert.equal(showSetupGuide(printers, { c: status("c", true) }), true);
  });
});
