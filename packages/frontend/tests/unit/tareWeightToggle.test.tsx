import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { hasMissingValues, type Inventory, type SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { anyTareEnabled, tareEnabledFor, tareToSave } from "../../src/lib/tareWeight.js";
import { filterForBulkEdit, NO_BULK_EDIT_FILTER, SpoolBulkEditFilters } from "../../src/components/SpoolBulkEditFilters.js";
import { SpoolBulkEditList } from "../../src/components/SpoolBulkEditList.js";
import { SpoolBulkEditValues } from "../../src/components/SpoolBulkEditValues.js";
import { SpoolStorageFields } from "../../src/components/SpoolStorageFields.js";
import { EMPTY_BULK_EDIT_VALUES } from "../../src/lib/bulkEditForm.js";

const inventory = (id: string, tareWeightEnabled: boolean): Inventory => ({ id, tareWeightEnabled }) as Inventory; // Test-Fixture: nur diese Felder werden gelesen
const spool = {
  id: "s1",
  manufacturerId: "bambu",
  manufacturerName: "Bambu Lab",
  materialId: "basic",
  materialName: "PLA Basic",
  colorName: "Schwarz",
  colorHex: "#000000",
  remainingWeightG: 800,
  purchasePriceCents: 1999,
  location: "Regal A",
  tareWeightG: null
} as SpoolWithRelations; // Test-Fixture

describe("Leergewicht je Lager abschaltbar: Regeln", () => {
  it("gilt ohne Angabe als eingeschaltet", () => {
    const list = [inventory("aus", false), inventory("an", true)];
    assert.equal(tareEnabledFor(list, "aus"), false);
    assert.equal(tareEnabledFor(list, "an"), true);
    assert.equal(tareEnabledFor(list, "unbekannt"), true);
    assert.equal(anyTareEnabled(list), true);
    assert.equal(anyTareEnabled([inventory("aus", false)]), false);
    assert.equal(anyTareEnabled([]), true);
  });

  it("laesst einen gespeicherten Wert unangetastet, solange das Feld ausgeblendet ist", () => {
    assert.equal(tareToSave(true, " 216 ", 250), 216);
    assert.equal(tareToSave(true, "", 250), null);
    assert.equal(tareToSave(false, "", 250), 250);
    assert.equal(tareToSave(false, "216", null), null);
    assert.equal(tareToSave(false, "216", undefined), null);
  });

  it("zaehlt ein fehlendes Leergewicht dann nicht mehr als fehlende Angabe", () => {
    assert.equal(hasMissingValues(spool), true);
    assert.equal(hasMissingValues(spool, false), false);
    const onlyMissing = { ...NO_BULK_EDIT_FILTER, onlyMissing: true };
    assert.equal(filterForBulkEdit([spool], onlyMissing).length, 1);
    assert.equal(filterForBulkEdit([spool], onlyMissing, false).length, 0);
  });
});

describe("Leergewicht je Lager abschaltbar: Oberflaeche", () => {
  const noop = (): undefined => undefined;
  const views = (showTare: boolean): string =>
    renderToStaticMarkup(
      <>
        <SpoolBulkEditFilters spools={[spool]} filter={NO_BULK_EDIT_FILTER} showTare={showTare} onChange={noop} />
        <SpoolBulkEditList spools={[spool]} selected={new Set()} showTare={showTare} onToggle={noop} />
        <SpoolBulkEditValues values={EMPTY_BULK_EDIT_VALUES} locations={[]} defaultTare={250} showTare={showTare} onChange={noop} />
        <SpoolStorageFields values={{ tareWeightG: "", location: "", purchasedAt: "" }} locations={[]} showTare={showTare} onChange={noop} />
      </>
    );

  it("zeigt ausgeschaltet nirgends mehr etwas zum Leergewicht", () => {
    const html = views(false);
    assert.doesNotMatch(html, /Leergewicht/i);
    assert.match(html, /bei denen Preis oder Lagerort fehlt/);
    assert.match(html, /Kaufdatum/);
    assert.match(html, /Regal A/);
  });

  it("zeigt eingeschaltet alles wie bisher", () => {
    const html = views(true);
    assert.match(html, /Preis, Lagerort oder Leergewicht fehlt/);
    assert.match(html, /kein Leergewicht/);
    assert.match(html, /Standard übernehmen \(250 g\)/);
    assert.match(html, /Leergewicht der Spule/);
  });
});
