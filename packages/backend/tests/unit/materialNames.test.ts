import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { CATALOG_MATERIALS } from "../../src/services/catalogData.js";
import { catalogMaterialName, materialKey, pickMaterial } from "../../src/services/materialNames.js";
import { mapBambuSpool } from "../../src/services/bambuSpoolMapping.js";

describe("Materialnamen: Schreibweisen der Bambu-Cloud", () => {
  it("uebersetzt 'ASA-Aero' der Cloud in den Namen der Stammdaten", () => {
    const mapped = mapBambuSpool({ id: "c1", filamentVendor: "Bambu Lab", filamentType: "ASA", filamentName: "ASA-Aero", color: "#F5F1DDFF" });
    assert.equal(mapped.materialName, "ASA Aero");
  });

  it("laesst unbekannte Namen und andere Hersteller, wie sie sind", () => {
    assert.equal(catalogMaterialName("Bambu Lab", "ASA-Ultra"), null);
    assert.equal(catalogMaterialName("Anderer Hersteller", "ASA-Aero"), null);
    assert.equal(mapBambuSpool({ id: "c2", filamentVendor: "Anderer Hersteller", filamentName: "ASA-Aero" }).materialName, "ASA-Aero");
  });

  it("haelt Zeichen auseinander, die ein anderes Material bedeuten", () => {
    assert.notEqual(materialKey("PLA+"), materialKey("PLA"));
    assert.equal(materialKey("PETG-HF"), materialKey("petg hf"));
  });

  it("die mitgelieferten Materialien bleiben je Hersteller eindeutig, auch ohne Leerzeichen und Bindestriche", () => {
    const keys = CATALOG_MATERIALS.map((entry) => `${entry.manufacturer ?? ""}|${materialKey(entry.name)}`);
    assert.equal(new Set(keys).size, keys.length);
  });

  it("waehlt zuerst das Material des Herstellers, exakt vor aehnlich, dann das allgemeine", () => {
    const own = { name: "ASA Aero", manufacturerId: "b" };
    const ownVariant = { name: "ASA-Aero", manufacturerId: "b" };
    const generic = { name: "ASA-Aero", manufacturerId: null };
    assert.equal(pickMaterial([generic, ownVariant, own], "b", "ASA Aero"), own);
    assert.equal(pickMaterial([generic, ownVariant], "b", "ASA Aero"), ownVariant);
    assert.equal(pickMaterial([generic], "b", "ASA Aero"), generic);
    assert.equal(pickMaterial([own], "andere", "ASA Aero"), undefined);
  });
});
