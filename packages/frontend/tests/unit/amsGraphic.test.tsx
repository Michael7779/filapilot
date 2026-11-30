import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { AmsSlotView } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { AmsGraphic } from "../../src/components/AmsGraphic.js";
import { amsSlotCode, readableTextColor } from "../../src/lib/amsDisplay.js";

function slot(slotIndex: number, over: Partial<AmsSlotView> = {}): AmsSlotView {
  return {
    slotIndex,
    reportedMaterial: null,
    reportedColorHex: null,
    remainingPercent: null,
    spoolId: null,
    spoolLabel: null,
    ...over
  };
}

const slots = [
  slot(0, { reportedMaterial: "PLA", reportedColorHex: "#FFFFFF", remainingPercent: 100, spoolLabel: "PLA Basic Weiss", auto: true }),
  slot(1, { reportedMaterial: "PLA", reportedColorHex: "#9B9EA0", remainingPercent: 54 }),
  slot(2, { reportedMaterial: "PETG", reportedColorHex: "#FFFFFF" }),
  slot(3, { reportedMaterial: "PLA", reportedColorHex: "#C12E1F", remainingPercent: 87, spoolLabel: "PLA Basic Rot" }),
  slot(254, { reportedMaterial: "TPU", reportedColorHex: "#000000" })
];

const render = (over: Partial<Parameters<typeof AmsGraphic>[0]> = {}): string =>
  renderToStaticMarkup(<AmsGraphic slots={slots} units={[0]} activeSlotIndex={null} humidity={[]} {...over} />);

describe("AMS als Grafik", () => {
  it("benennt die Faecher wie die Bambu-App (A1 bis D4, extern)", () => {
    assert.deepEqual([0, 3, 4, 15, 254].map(amsSlotCode), ["A1", "A4", "B1", "D4", "Ext"]);
  });

  it("waehlt auf hellen Farben dunkle und auf dunklen Farben helle Schrift", () => {
    assert.equal(readableTextColor("#FFFFFF"), "#1A1A1A");
    assert.equal(readableTextColor("#000000"), "#FFFFFF");
    assert.equal(readableTextColor("#C12E1F"), "#FFFFFF");
    assert.equal(readableTextColor(null), "#1A1A1A");
  });

  it("zeigt je Fach Kuerzel, gemeldetes Material in seiner Farbe, Fuellstand und zugeordnete Spule", () => {
    const html = render();
    for (const text of ["A1", "A2", "A3", "A4", "Ext", "PETG", "TPU", "PLA Basic Weiss", "PLA Basic Rot", "54 %", "auto", "Keine Spule"]) {
      assert.ok(html.includes(text), text);
    }
    assert.match(html, /background-color:#C12E1F/);
    assert.match(html, /width:54%/);
  });

  const GREEN = /border-\[var\(--color-ams-active\)\]/g;

  it("zeigt das geladene Fach wie Bambu Studio nur am Weg bis zur Duese, ohne Rahmen", () => {
    assert.doesNotMatch(render(), /data-loaded="true"|data-active-path|data-partial-path/);
    const html = render({ activeSlotIndex: 1 });
    assert.equal(html.match(/data-loaded="true"/g)?.length, 1);
    assert.match(html, /<path d="M 150 0 V 12 H 200 V 24 H 400 V 36" data-active-path="1"[^>]*stroke="#9B9EA0"/);
    assert.match(html, /data-nozzle="#9B9EA0"/);
    assert.equal(html.match(GREEN), null);
  });

  it("zeichnet auch den Weg der externen Spule bis zur Duese", () => {
    assert.match(render({ activeSlotIndex: 254 }), /<path d="M 450 0 V 24 H 400 V 36" data-active-path="254"/);
  });

  it("rahmt nur das ausgewaehlte Fach gruen, unabhaengig davon, welches geladen ist", () => {
    const html = render({ activeSlotIndex: 1, selectedSlotIndex: 3, onSelect: () => undefined });
    assert.equal(html.match(GREEN)?.length, 1);
    assert.match(html, /aria-label="A4, PLA Basic Rot"[^>]*aria-pressed="true"/);
    assert.equal(render({ onSelect: () => undefined }).match(GREEN), null);
  });

  it("zeigt die Luftfeuchte nur, wenn der Drucker sie meldet", () => {
    assert.doesNotMatch(render(), /Luftfeuchte/);
    assert.match(render({ humidity: [{ unit: 0, percent: 38 }] }), /Luftfeuchte[^<]*38 %/);
  });

  it("macht die Faecher nur mit Schreibrecht anklickbar", () => {
    assert.doesNotMatch(render(), /<button/);
    assert.equal(render({ onSelect: () => undefined }).match(/<button/g)?.length, 5);
  });

  it("zeigt weitere AMS-Einheiten als eigene Reihe, die externe Spule nur einmal", () => {
    const html = render({ units: [0, 1], onSelect: () => undefined });
    assert.ok(html.includes("B4"));
    assert.equal(html.match(/<button/g)?.length, 9);
    // Der Weg erscheint nur in der Reihe, zu der das geladene Fach gehoert.
    assert.equal(render({ units: [0, 1], activeSlotIndex: 5 }).match(/data-active-path="5"/g)?.length, 1);
  });

  it("zeigt waehrend des Ladens den Hinweis und den Weg nur bis zum Verteiler", () => {
    const html = render({ change: { action: "loading", slotIndex: 1 } });
    assert.match(html, /role="status"[^>]*>Filament wird geladen … \(A2\)</);
    assert.match(html, /<path d="M 150 0 V 12 H 200" data-partial-path="1"[^>]*stroke="#9B9EA0"/);
    assert.doesNotMatch(html, /data-active-path|data-nozzle="#/);
    assert.equal(html.match(/data-pending="true"/g)?.length, 1);
    assert.equal(html.match(GREEN), null);
  });

  it("nimmt waehrend eines Wechsels den halben Weg, auch wenn das Fach noch als geladen gemeldet ist", () => {
    const html = render({ activeSlotIndex: 3, change: { action: "unloading", slotIndex: 3 } });
    assert.match(html, /data-partial-path="3"/);
    assert.doesNotMatch(html, /data-active-path/);
  });

  it("nennt Entladen und Wechseln, ohne Fach ohne Kuerzel, und sonst nichts", () => {
    assert.match(render({ change: { action: "unloading", slotIndex: 254 } }), />Filament wird entladen … \(Ext\)</);
    assert.match(render({ change: { action: "changing", slotIndex: null } }), />Filament wird gewechselt …</);
    assert.doesNotMatch(render(), /role="status"/);
  });

  it("macht das geladene Fach auch bei weissem Filament deutlich: Klartext, gruenes Kuerzel, Weg mit gruenem Rand", () => {
    const html = render({ activeSlotIndex: 0 });
    assert.ok(html.includes(">Geladen: A1 · PLA Basic Weiss<"));
    assert.equal(html.match(/data-loaded-code="true"/g)?.length, 1);
    assert.match(html, /data-path-edge="0"[^>]*stroke="var\(--color-ams-active\)"/);
  });

  it("nennt ohne zugeordnete Spule das gemeldete Material und schweigt ohne geladenes Fach oder waehrend eines Wechsels", () => {
    assert.ok(render({ activeSlotIndex: 254 }).includes(">Geladen: Ext · TPU<"));
    assert.doesNotMatch(render(), /Geladen:|data-loaded-code="true"|data-path-edge/);
    assert.doesNotMatch(render({ activeSlotIndex: 1, change: { action: "unloading", slotIndex: 1 } }), /Geladen:/);
  });
});
