import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { differsFromReportedMaterial, type AmsSlotView, type PrinterPublic, type SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { cardColumnsClass, printerGridClass } from "../../src/lib/printerLayout.js";
import { printerMenuItems, type PrinterMenuOptions } from "../../src/lib/printerMenu.js";
import { amsMismatches } from "../../src/lib/amsMismatch.js";
import { AmsGraphic } from "../../src/components/AmsGraphic.js";
import { PrinterCard } from "../../src/components/PrinterCard.js";
import { PrinterCardMenu } from "../../src/components/PrinterCardMenu.js";

const printer: PrinterPublic = {
  id: "p1",
  name: "P1S",
  connectionMode: "CLOUD",
  ipAddress: null,
  serialNumber: "S",
  syncMode: "LIVE",
  syncIntervalSeconds: 60,
  inventoryId: "",
  inventoryName: "Lager",
  sharedInventoryIds: [],
  createdAt: new Date(),
  cameraIpAddress: null,
  hasCamera: true
};

const nothing = (): void => undefined;

describe("Drucker-Seite auf breiten Bildschirmen", () => {
  it("gibt einem einzelnen Drucker die ganze Breite und stellt ab zwei Druckern Spalten auf", () => {
    assert.match(printerGridClass(1), /lg:grid-cols-1/);
    assert.match(printerGridClass(2), /sm:grid-cols-2/);
    assert.doesNotMatch(printerGridClass(2), /grid-cols-3|lg:grid-cols-1/);
    assert.match(printerGridClass(3), /xl:grid-cols-3/);
  });

  it("teilt eine breite Karte in zwei Spalten; die Bildgroesse bestimmt die Breite der Kameraspalte", () => {
    assert.match(cardColumnsClass("small", true), /@4xl:grid-cols-\[2fr_3fr\]/);
    assert.match(cardColumnsClass("normal", true), /@4xl:grid-cols-\[3fr_2fr\]/);
    assert.match(cardColumnsClass("large", true), /@4xl:grid-cols-\[7fr_3fr\]/);
    assert.match(cardColumnsClass("large", false), /@4xl:grid-cols-2/);
  });

  it("zeigt die Verbindungsart samt Sync-Modus im Kopf und die Aktionen nur im Menue", () => {
    const html = renderToStaticMarkup(
      <PrinterCard printer={printer} status={undefined} canEdit onMove={nothing} onChangeConnection={nothing} />
    );
    assert.match(html, /Über die Bambu Cloud · <span title="Sync-Modus">Live<\/span>/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /aria-label="Aktionen für P1S"/);
    assert.doesNotMatch(html, /Verbindung ändern|In anderes Lager verschieben|Kamera ausblenden/);
  });
});

describe("Menue der Drucker-Karte", () => {
  const options: PrinterMenuOptions = { hasCamera: true, cameraHidden: false, onHideCamera: nothing };
  const keys = (over: Partial<PrinterMenuOptions>): string[] => printerMenuItems({ ...options, ...over }).map((item) => item.key);

  it("bietet jedem das Ausblenden, Einstellungen und Verschieben nur mit dem passenden Recht", () => {
    assert.deepEqual(keys({}), ["hideCamera"]);
    assert.deepEqual(keys({ onCameraSettings: nothing, onChangeConnection: nothing, onMove: nothing }), [
      "cameraSettings",
      "hideCamera",
      "changeConnection",
      "move"
    ]);
    assert.deepEqual(keys({ hasCamera: false, onCameraSettings: nothing }), []);
    assert.deepEqual(keys({ cameraHidden: true }), []);
  });

  it("erscheint ohne Eintraege gar nicht", () => {
    assert.equal(renderToStaticMarkup(<PrinterCardMenu label="Aktionen" items={[]} />), "");
  });
});

function slot(slotIndex: number, over: Partial<AmsSlotView> = {}): AmsSlotView {
  return { slotIndex, reportedMaterial: null, reportedColorHex: null, remainingPercent: null, spoolId: null, spoolLabel: null, ...over };
}

function spool(id: string, material: string): SpoolWithRelations {
  // Nur die hier gelesenen Felder
  return { id, materialName: material } as SpoolWithRelations;
}

describe("Falsche Spule im AMS-Fach", () => {
  const spools = [spool("petg", "PETG Basic"), spool("pla", "PLA Matte")];

  it("erkennt eine andere Materialart als gemeldet, nicht aber Sorten derselben Art", () => {
    assert.equal(differsFromReportedMaterial("PETG Basic", "ABS"), true);
    assert.equal(differsFromReportedMaterial("PLA Matte", "PLA"), false);
    assert.equal(differsFromReportedMaterial("PETG Basic", null), false);
  });

  it("nennt die Faecher, deren Spule nicht zum Drucker passt", () => {
    const slots = [
      slot(0, { reportedMaterial: "ABS", spoolId: "petg", spoolLabel: "PETG Basic Schwarz" }),
      slot(1, { reportedMaterial: "PLA", spoolId: "pla", spoolLabel: "PLA Matte Rot" }),
      slot(2, { reportedMaterial: "ABS" }),
      slot(3, { spoolId: "petg", spoolLabel: "PETG Basic Schwarz" }),
      slot(254, { reportedMaterial: "ABS", spoolId: "unbekannt", spoolLabel: "?" })
    ];
    assert.deepEqual(amsMismatches(slots, spools), [{ slotIndex: 0, reported: "ABS", spoolLabel: "PETG Basic Schwarz" }]);
  });

  it("markiert das Fach und erklaert den Widerspruch in einem Satz", () => {
    const slots = [slot(3, { reportedMaterial: "ABS", spoolId: "petg", spoolLabel: "PETG Basic Schwarz" })];
    const mismatches = amsMismatches(slots, spools);
    const html = renderToStaticMarkup(<AmsGraphic slots={slots} units={[0]} activeSlotIndex={null} humidity={[]} mismatches={mismatches} />);
    assert.equal(html.match(/data-mismatch="true"/g)?.length, 1);
    assert.match(html, /A4: Der Drucker meldet ABS, zugeordnet ist „PETG Basic Schwarz“/);
  });
});
