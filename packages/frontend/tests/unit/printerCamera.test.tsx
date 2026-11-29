// Die IP-Adressen sind Testdaten; die Verbindung ist nachgebaut, dorthin wird nichts aufgebaut.
/* eslint-disable sonarjs/no-hardcoded-ip */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrinterPublic } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { PrinterCamera } from "../../src/components/PrinterCamera.js";

function printer(over: Partial<PrinterPublic> = {}): PrinterPublic {
  return {
    id: "p1",
    name: "P1S",
    connectionMode: "CLOUD",
    ipAddress: null,
    serialNumber: "S",
    syncMode: "LIVE",
    syncIntervalSeconds: 60,
    inventoryId: "i",
    createdAt: new Date(),
    cameraIpAddress: null,
    hasCamera: false,
    ...over
  };
}

const render = (value: PrinterPublic, canConfigure: boolean): string =>
  renderToStaticMarkup(<PrinterCamera printer={value} canConfigure={canConfigure} />);

describe("Kamera auf der Drucker-Karte", () => {
  it("bietet nur dem Besitzer eines Cloud-Druckers die Einrichtung an", () => {
    assert.match(render(printer(), true), /Kamera einrichten/);
    assert.equal(render(printer(), false), "");
    assert.equal(render(printer({ connectionMode: "LOCAL" }), true), "");
  });

  it("zeigt eine eingerichtete Kamera allen, die Einstellungen nur dem Besitzer", () => {
    const set = printer({ hasCamera: true, cameraIpAddress: "192.168.1.50" });
    assert.match(render(set, false), /Kamera ausblenden/);
    assert.match(render(set, false), /Kamerabild wird geladen/);
    assert.doesNotMatch(render(set, false), /Kamera-Einstellungen/);
    assert.match(render(set, true), /Kamera-Einstellungen/);
  });
});
