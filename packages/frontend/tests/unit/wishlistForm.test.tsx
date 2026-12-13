import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { Material, WishlistItem } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistForm } from "../../src/components/WishlistForm.js";
import { WishlistColorSelect } from "../../src/components/WishlistColorSelect.js";
import { WishlistMaterialSelect, materialAfterManufacturerChange } from "../../src/components/WishlistMaterialSelect.js";

const item: WishlistItem = {
  id: "w1",
  kind: "FILAMENT",
  shopUrl: null,
  title: "Bambu Lab PLA Matte Zitronengelb",
  note: null,
  quantity: 1,
  status: "OPEN",
  delivery: "ANY",
  stockedAt: null,
  inOrder: false,
  unitPriceCents: null,
  manufacturerId: "m1",
  manufacturerName: "Bambu Lab",
  materialId: "p1",
  materialName: "PLA Matte",
  colorName: "Zitronengelb",
  colorHex: "#F7D959",
  addedByUserId: null,
  addedByName: "micky",
  createdAt: new Date("2026-12-01T10:00:00Z"),
  updatedByName: null,
  updatedAt: new Date("2026-12-01T10:00:00Z")
};

const render = (editing: WishlistItem | null): string =>
  renderToStaticMarkup(<WishlistForm editing={editing} onSaved={async () => undefined} onClose={() => undefined} />);

describe("Wunschliste: Wunsch im eigenen Fenster", () => {
  it("oeffnet das Bearbeiten als Dialog mit Ueberschrift, Speichern und Abbrechen", () => {
    const html = render(item);
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    assert.ok(html.includes("Wunsch bearbeiten"));
    assert.ok(html.includes("Speichern"));
    assert.ok(html.includes("Abbrechen"));
  });

  it("oeffnet das Hinzufuegen ebenfalls als Dialog, ohne Bearbeiten-Ueberschrift", () => {
    const html = render(null);
    assert.match(html, /role="dialog"/);
    assert.ok(html.includes("Wunsch hinzufügen"));
    assert.ok(!html.includes("Wunsch bearbeiten"));
  });
});

describe("Wunschliste: Farbauswahl im Dialog", () => {
  it("zeigt eine Farbe, die der Hersteller bei diesem Material nicht anbietet, nicht waehlbar mit Hinweis", () => {
    const html = renderToStaticMarkup(
      <WishlistColorSelect value={{ name: "Schwarz", hex: "#000000" }} onChange={() => undefined} manufacturerName="Bambu Lab" materialName="PLA Matte" className="x" />
    );
    assert.match(html, /<option value="Schwarz" disabled="" selected="">Schwarz \(gibt es hier nicht\)<\/option>/);
    assert.match(html, /<option value="Anthrazit">Anthrazit<\/option>/);
  });

  it("laesst angebotene Farben waehlbar", () => {
    const html = renderToStaticMarkup(
      <WishlistColorSelect value={{ name: "Anthrazit", hex: "#000000" }} onChange={() => undefined} manufacturerName="Bambu Lab" materialName="PLA Matte" className="x" />
    );
    assert.ok(!html.includes("disabled"));
  });
});

describe("Wunschliste: Materialauswahl wie bei der Spule", () => {
  const material = (id: string, name: string, manufacturerId: string | null): Material => ({
    id,
    name,
    manufacturerId,
    printTempMinC: 190,
    printTempMaxC: 230,
    bedTempC: 60,
    bedTempMaxC: null,
    densityGCm3: null,
    filamentDiameterMm: 1.75,
    priceRefillCents: null,
    priceWithSpoolCents: null
  });
  const materials = [
    material("m-generic-pla", "PLA", null),
    material("m-generic-petg", "PETG", null),
    material("m-bambu-basic", "PLA Basic", "bambu"),
    material("m-bambu-matte", "PLA Matte", "bambu"),
    material("m-sunlu-pla", "PLA+", "sunlu")
  ];
  const render = (manufacturerId: string, value: string): string =>
    renderToStaticMarkup(<WishlistMaterialSelect materials={materials} manufacturerId={manufacturerId} value={value} onChange={() => undefined} className="x" />);

  it("bietet bei einem Hersteller mit eigenen Materialien nur diese an, kein allgemeines PLA", () => {
    const html = render("bambu", "m-bambu-basic");
    assert.ok(html.includes(">PLA Basic<"));
    assert.ok(html.includes(">PLA Matte<"));
    assert.ok(!html.includes(">PLA<"));
    assert.ok(!html.includes(">PETG<"));
    assert.ok(!html.includes("PLA+"));
  });

  it("bietet bei einem Hersteller ohne eigene Materialien die allgemeinen an", () => {
    const html = render("unbekannt", "");
    assert.ok(html.includes(">PLA<"));
    assert.ok(html.includes(">PETG<"));
    assert.ok(!html.includes("PLA Basic"));
  });

  it("zeigt ein gespeichertes Material, das der Hersteller nicht anbietet, nicht waehlbar mit Hinweis", () => {
    const html = render("bambu", "m-generic-pla");
    assert.match(html, /<option value="m-generic-pla" disabled="" selected="">PLA \(gibt es hier nicht\)<\/option>/);
    assert.doesNotMatch(render("bambu", "m-bambu-basic"), /disabled/);
  });

  it("setzt beim Herstellerwechsel ein nicht passendes Material zurueck und behaelt ein passendes", () => {
    assert.equal(materialAfterManufacturerChange(materials, "bambu", "m-generic-pla"), "");
    assert.equal(materialAfterManufacturerChange(materials, "bambu", "m-bambu-matte"), "m-bambu-matte");
    assert.equal(materialAfterManufacturerChange(materials, "", "m-generic-pla"), "m-generic-pla");
    assert.equal(materialAfterManufacturerChange(materials, "sunlu", "m-bambu-basic"), "");
  });
});
