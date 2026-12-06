import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { catalogColorFor, DEFAULT_COLOR_PRESETS, getColorPresets, isColorOfferedByCatalog } from "@filapilot/shared";

describe("getColorPresets", () => {
  it("liefert die hinterlegten Farben fuer eine bekannte Hersteller+Material-Kombination", () => {
    const presets = getColorPresets("Bambu Lab", "PLA Basic");
    assert.ok(presets.length > 0);
    assert.notDeepEqual(presets, DEFAULT_COLOR_PRESETS);
    assert.ok(presets.some((preset) => preset.name === "Jade-Weiß"));
  });

  it("liefert unterschiedliche Listen fuer unterschiedliche Material-Linien desselben Herstellers", () => {
    const basic = getColorPresets("Bambu Lab", "PLA Basic");
    const matte = getColorPresets("Bambu Lab", "PLA Matte");
    assert.notDeepEqual(basic, matte);
  });

  it("kennt eigene Farben fuer Bambu Lab PETG Basic und PETG Translucent (gueltige, eindeutige Eintraege)", () => {
    for (const material of ["PETG Basic", "PETG Translucent"]) {
      const presets = getColorPresets("Bambu Lab", material);
      assert.notDeepEqual(presets, DEFAULT_COLOR_PRESETS);
      assert.ok(presets.every((preset) => /^#[0-9A-F]{6}$/.test(preset.hex)), material);
      assert.equal(new Set(presets.map((preset) => preset.name)).size, presets.length, material);
    }
    assert.ok(getColorPresets("Bambu Lab", "PETG Translucent").some((preset) => preset.name === "Transparent"));
    assert.ok(getColorPresets("Bambu Lab", "PETG Basic").some((preset) => preset.name === "Natur"));
  });

  it("faellt auf die generische Liste zurueck, wenn kein Material gewaehlt ist", () => {
    assert.deepEqual(getColorPresets("Bambu Lab", null), DEFAULT_COLOR_PRESETS);
    assert.deepEqual(getColorPresets(null, null), DEFAULT_COLOR_PRESETS);
  });

  it("faellt auf die generische Liste zurueck, wenn der Hersteller keine eigenen Farben hinterlegt hat", () => {
    assert.deepEqual(getColorPresets("Unbekannte Marke GmbH", "PLA"), DEFAULT_COLOR_PRESETS);
  });
});

describe("Farben des Herstellers pruefen und zuordnen", () => {
  it("erkennt, ob der Hersteller eine Farbe bei diesem Material anbietet", () => {
    assert.equal(isColorOfferedByCatalog("Bambu Lab", "PLA Matte", "Anthrazit"), true);
    assert.equal(isColorOfferedByCatalog("Bambu Lab", "PLA Matte", "anthrazit"), true);
    assert.equal(isColorOfferedByCatalog("Bambu Lab", "PLA Matte", "Schwarz"), false);
    assert.equal(isColorOfferedByCatalog("Bambu Lab", "PLA Matte", "Grau"), false);
    // ohne eigene Farbliste kann man es nicht beurteilen
    assert.equal(isColorOfferedByCatalog("Anderer Hersteller", "PLA", "Grau"), true);
    assert.equal(isColorOfferedByCatalog(null, null, "Grau"), true);
  });

  it("ordnet eine vorhandene Farbe der Liste des Herstellers zu: gleicher Name, sonst exakt gleicher Farbwert", () => {
    assert.deepEqual(catalogColorFor("Bambu Lab", "PLA Matte", { name: "Schwarz", hex: "#000000" }), { name: "Anthrazit", hex: "#000000" });
    assert.equal(catalogColorFor("Bambu Lab", "PLA Matte", { name: "anthrazit", hex: null })?.name, "Anthrazit");
    assert.equal(catalogColorFor("Bambu Lab", "PLA Matte", { name: "Grau", hex: "#8A8A8A" }), null);
    assert.equal(catalogColorFor("Anderer Hersteller", "PLA", { name: "Schwarz", hex: "#000000" }), null);
  });
});
