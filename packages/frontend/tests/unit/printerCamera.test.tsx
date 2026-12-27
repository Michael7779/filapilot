// Die IP-Adressen sind Testdaten; die Verbindung ist nachgebaut, dorthin wird nichts aufgebaut.
/* eslint-disable sonarjs/no-hardcoded-ip */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrinterPublic } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { PrinterCamera } from "../../src/components/PrinterCamera.js";
import { PrinterCard } from "../../src/components/PrinterCard.js";
import { toCameraSize, type CameraView } from "../../src/hooks/useCameraView.js";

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
    inventoryName: "Lager",
    sharedInventoryIds: [],
    createdAt: new Date(),
    cameraIpAddress: null,
    hasCamera: false,
    ...over
  };
}

const view = (over: Partial<CameraView> = {}): CameraView => ({ hidden: false, size: "normal", toggleHidden: () => undefined, setSize: () => undefined, ...over });

const render = (value: PrinterPublic, canConfigure: boolean, camera: CameraView = view()): string =>
  renderToStaticMarkup(<PrinterCamera printer={value} canConfigure={canConfigure} view={camera} onConfigure={() => undefined} />);

// Karte mit den im Browser gemerkten Werten (nachgebauter Speicher)
function renderCard(value: PrinterPublic, stored: Record<string, string>): string {
  Object.assign(globalThis, { window: { localStorage: { getItem: (key: string) => stored[key] ?? null } } });
  try {
    return renderToStaticMarkup(<PrinterCard printer={value} status={undefined} canEdit={false} />);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
}

describe("Kamera auf der Drucker-Karte", () => {
  it("bietet nur dem Besitzer eines Cloud-Druckers die Einrichtung an", () => {
    assert.match(render(printer(), true), /Kamera einrichten/);
    assert.equal(render(printer(), false), "");
    assert.equal(render(printer({ connectionMode: "LOCAL" }), true), "");
  });

  it("hebt die Einrichtung als Feld an der Stelle des Bildes mit deutlichem Button hervor", () => {
    const html = render(printer(), true);
    assert.match(html, /border-dashed/);
    assert.match(html, /<svg[^>]*aria-hidden="true"/);
    assert.match(html, /<button[^>]*style="background-color:var\(--accent\)"[^>]*>Kamera einrichten<\/button>/);
  });

  it("legt bei eingerichteter Kamera nur die Bildgroesse ans Bild, ohne weitere Knoepfe und ohne Einrichtungs-Feld", () => {
    const html = render(printer({ hasCamera: true, cameraIpAddress: "192.168.1.50" }), true);
    assert.equal(html.match(/<button/g)?.length, 3);
    assert.match(html, /@4xl:absolute/);
    assert.doesNotMatch(html, /border-dashed/);
  });

  const camera = printer({ hasCamera: true, cameraIpAddress: "192.168.1.50", inventoryId: "" });

  it("laesst die Bildgroesse waehlen und markiert die gewaehlte; ohne sichtbares Bild gibt es keine Wahl", () => {
    const html = render(camera, false, view({ size: "small" }));
    assert.match(html, /aria-label="Bildgröße"/);
    assert.match(html, /<button[^>]*aria-pressed="true"[^>]*>Klein<\/button>/);
    assert.match(html, /<button[^>]*aria-pressed="false"[^>]*>Normal<\/button>/);
    assert.match(html, /<button[^>]*aria-pressed="false"[^>]*>Groß<\/button>/);
    assert.doesNotMatch(render(camera, false, view({ hidden: true })), /Bildgröße/);
    assert.doesNotMatch(render(printer(), true), /Bildgröße/);
  });

  it("'Klein' halbiert das Bild, 'Normal' und 'Groß' nutzen die volle Breite ihrer Spalte", () => {
    assert.match(render(camera, false, view({ size: "small" })), /class="w-1\/2 @4xl:w-full"/);
    assert.doesNotMatch(render(camera, false, view({ size: "large" })), /w-1\/2/);
  });

  it("'Groß' macht die Karte breit; der Wert gilt je Drucker und nur bei sichtbarem Bild", () => {
    const large = { "filapilot.camera.size.p1": "large" };
    assert.match(renderCard(camera, large), /data-camera-size="large"/);
    assert.doesNotMatch(renderCard(camera, {}), /data-camera-size/);
    assert.doesNotMatch(renderCard(camera, { "filapilot.camera.size.p2": "large" }), /data-camera-size/);
    assert.doesNotMatch(renderCard(camera, { ...large, "filapilot.camera.hidden.p1": "1" }), /data-camera-size/);
    assert.doesNotMatch(renderCard(printer({ inventoryId: "" }), large), /data-camera-size/);
  });

  it("nimmt nur bekannte Groessen an, sonst 'Normal'", () => {
    assert.deepEqual(["small", "large", "normal", "riesig", "", null].map(toCameraSize), ["small", "large", "normal", "normal", "normal", "normal"]);
  });

  it("zeigt eine eingerichtete Kamera allen; ausgeblendet laesst sie sich mit einem Knopf zurueckholen", () => {
    const set = printer({ hasCamera: true, cameraIpAddress: "192.168.1.50" });
    assert.match(render(set, false), /Kamerabild wird geladen/);
    const hidden = render(set, false, view({ hidden: true }));
    assert.match(hidden, /Kamera anzeigen/);
    assert.doesNotMatch(hidden, /Kamerabild wird geladen/);
  });
});
