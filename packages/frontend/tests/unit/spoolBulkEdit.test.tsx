import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { plannedBulkChanges, type Manufacturer, type SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { commonDefaultTare, countAffected, EMPTY_BULK_EDIT_VALUES, readBulkEditValues } from "../../src/lib/bulkEditForm.js";
import { knownLocations, purchaseDateToSave, toDateInput, todayInput } from "../../src/lib/spoolFields.js";
import { filterForBulkEdit, NO_BULK_EDIT_FILTER } from "../../src/components/SpoolBulkEditFilters.js";
import { SpoolBulkEditList } from "../../src/components/SpoolBulkEditList.js";

// Nur die Felder, die Massenaenderung und Liste lesen
const spool = (id: string, extra: Partial<SpoolWithRelations> = {}): SpoolWithRelations =>
  ({
    id,
    manufacturerId: "bambu",
    manufacturerName: "Bambu Lab",
    materialId: "basic",
    materialName: "PLA Basic",
    colorName: "Schwarz " + id,
    colorHex: "#000000",
    remainingWeightG: 800,
    purchasePriceCents: null,
    location: null,
    tareWeightG: null,
    ...extra
  }) as SpoolWithRelations; // Test-Fixture: die uebrigen Felder werden hier nicht gelesen

const complete = spool("voll", { purchasePriceCents: 1999, location: "Regal A", tareWeightG: 250 });

describe("Massenaenderung: Eingaben", () => {
  it("laesst leere Felder weg und rechnet den Preis in Cent um", () => {
    assert.deepEqual(readBulkEditValues(EMPTY_BULK_EDIT_VALUES), { kind: "empty" });
    assert.deepEqual(readBulkEditValues({ ...EMPTY_BULK_EDIT_VALUES, priceEuro: "19.99", location: "  Regal B " }), {
      kind: "ok",
      changes: { purchasePriceCents: 1999, location: "Regal B" }
    });
    assert.deepEqual(readBulkEditValues({ ...EMPTY_BULK_EDIT_VALUES, tare: "0" }), { kind: "ok", changes: { tareWeightG: 0 } });
  });

  it("meldet ungueltige Werte", () => {
    assert.equal(readBulkEditValues({ ...EMPTY_BULK_EDIT_VALUES, priceEuro: "-1" }).kind, "invalid");
    assert.equal(readBulkEditValues({ ...EMPTY_BULK_EDIT_VALUES, tare: "12.5" }).kind, "invalid");
    assert.equal(readBulkEditValues({ ...EMPTY_BULK_EDIT_VALUES, location: "x".repeat(61) }).kind, "invalid");
  });

  it("zaehlt nur Spulen, bei denen sich wirklich etwas aendert", () => {
    const draft = readBulkEditValues({ ...EMPTY_BULK_EDIT_VALUES, tare: "216" });
    assert.equal(countAffected([spool("leer"), complete], draft, false), 1);
    assert.equal(countAffected([spool("leer"), complete], draft, true), 2);
    assert.deepEqual(plannedBulkChanges(complete, { tareWeightG: 250 }, true), {});
  });

  it("bietet das Standard-Leergewicht nur an, wenn alle Spulen vom selben Hersteller sind", () => {
    const manufacturers: Manufacturer[] = [
      { id: "bambu", name: "Bambu Lab", defaultTareWeightG: 250 },
      { id: "other", name: "Anderer", defaultTareWeightG: null }
    ] as Manufacturer[]; // Test-Fixture
    assert.equal(commonDefaultTare([spool("a"), spool("b")], manufacturers), 250);
    assert.equal(commonDefaultTare([spool("a"), spool("b", { manufacturerId: "other" })], manufacturers), null);
    assert.equal(commonDefaultTare([], manufacturers), null);
  });
});

describe("Massenaenderung: Auswahlliste", () => {
  it("filtert nach fehlenden Angaben, Hersteller und Material", () => {
    const spools = [spool("leer"), complete, spool("petg", { materialId: "petg" })];
    const ids = (filter: typeof NO_BULK_EDIT_FILTER): string[] => filterForBulkEdit(spools, filter).map((item) => item.id);
    assert.deepEqual(ids(NO_BULK_EDIT_FILTER), ["leer", "voll", "petg"]);
    assert.deepEqual(ids({ ...NO_BULK_EDIT_FILTER, onlyMissing: true }), ["leer", "petg"]);
    assert.deepEqual(ids({ ...NO_BULK_EDIT_FILTER, materialId: "petg" }), ["petg"]);
    assert.deepEqual(ids({ ...NO_BULK_EDIT_FILTER, manufacturerId: "fremd" }), []);
  });

  it("zeigt je Spule, was fehlt oder eingetragen ist", () => {
    const html = renderToStaticMarkup(<SpoolBulkEditList spools={[spool("leer"), complete]} selected={new Set(["voll"])} showTare onToggle={() => undefined} />);
    assert.match(html, /kein Preis · kein Lagerort · kein Leergewicht · 800 g/);
    assert.match(html, /19,99\s€ · Regal A · Leergewicht 250 g · 800 g/);
    assert.equal(html.match(/checked=""/g)?.length, 1);
  });
});

describe("Kaufdatum und Lagerorte", () => {
  it("behaelt beim Bearbeiten das vorhandene Kaufdatum samt Uhrzeit", () => {
    const original = new Date("2026-11-01T14:30:00.000Z");
    assert.equal(purchaseDateToSave(toDateInput(original), original), original);
    assert.equal(purchaseDateToSave("2026-11-05", original)?.toISOString(), "2026-11-05T00:00:00.000Z");
    assert.equal(purchaseDateToSave("", original), null);
    assert.equal(purchaseDateToSave("", null), null);
  });

  it("liest auch ein Datum, das als Text vom Server kommt", () => {
    assert.equal(toDateInput("2026-11-01T14:30:00.000Z"), "2026-11-01");
    assert.equal(todayInput(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  });

  it("listet jeden Lagerort einmal, alphabetisch", () => {
    assert.deepEqual(knownLocations(["Regal 10", " Regal 2 ", null, "", "Box", "Box"], "de"), ["Box", "Regal 2", "Regal 10"]);
  });
});
