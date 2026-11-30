import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrinterLiveStatus } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { PrinterTelemetry } from "../../src/components/PrinterTelemetry.js";

type Telemetry = NonNullable<PrinterLiveStatus["telemetry"]>;

const values: Telemetry = {
  nozzleC: 202,
  nozzleTargetC: 220,
  bedC: 17,
  bedTargetC: 0,
  fans: { part: 100, aux: 50, chamber: 0 },
  speedLevel: 2,
  speedPercent: 100,
  lightOn: true
};

function status(telemetry: Telemetry, connected = true): PrinterLiveStatus {
  return {
    printerId: "p",
    connected,
    printing: false,
    printState: "idle",
    currentJobName: null,
    progressPercent: null,
    remainingSeconds: null,
    amsSlots: [],
    telemetry
  };
}

const render = (value: PrinterLiveStatus | undefined, canControl = true): string =>
  renderToStaticMarkup(<PrinterTelemetry printerId="p" status={value} canControl={canControl} />);

describe("Werte und Licht auf der Drucker-Karte", () => {
  it("zeigt Temperaturen mit Ziel, Luefter und Geschwindigkeit", () => {
    const html = render(status(values));
    for (const text of ["Düse", "202 / 220 °C", "Druckbett", "17 / 0 °C", "Bauteil 100 %", "Aux 50 %", "Gehäuse 0 %", "Standard · 100 %"]) {
      assert.ok(html.includes(text), text);
    }
  });

  it("bietet den Licht-Schalter mit seinem Zustand nur mit Schreibrecht an", () => {
    assert.match(render(status(values)), /<button[^>]*aria-pressed="true"[^>]*>.*Licht an/s);
    assert.match(render(status({ ...values, lightOn: false })), /<button[^>]*aria-pressed="false"[^>]*>.*Licht aus/s);
    const viewer = render(status(values), false);
    assert.doesNotMatch(viewer, /<button/);
    assert.ok(viewer.includes("Licht an"));
  });

  it("laesst Unbekanntes weg und zeigt ohne Verbindung oder Werte nichts", () => {
    const partial = render(
      status({ ...values, nozzleTargetC: null, fans: { part: 30, aux: null, chamber: null }, speedLevel: null, speedPercent: null, lightOn: null })
    );
    assert.ok(partial.includes("202 °C"));
    assert.doesNotMatch(partial, /Aux|Geschwindigkeit|Licht/);
    const nothing: Telemetry = { nozzleC: null, nozzleTargetC: null, bedC: null, bedTargetC: null, fans: { part: null, aux: null, chamber: null }, speedLevel: null, speedPercent: null, lightOn: null };
    assert.equal(render(status(nothing)), "");
    assert.equal(render(status(values, false)), "");
    assert.equal(render(undefined), "");
  });
});
