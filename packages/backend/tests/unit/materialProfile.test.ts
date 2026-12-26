import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_MATERIAL_PROFILES,
  bestRatingColumns,
  findMaterialProfile,
  materialProfileSchema,
  materialProfileTypeSchema,
  materialProfileValuesSchema,
  materialTypeOf,
  mergeMaterialProfiles,
  typesWithoutProfile,
  type MaterialProfile
} from "@filapilot/shared";

const pla = (): MaterialProfile => {
  const found = DEFAULT_MATERIAL_PROFILES.find((entry) => entry.type === "PLA");
  assert.ok(found);
  return found;
};

describe("Materialeigenschaften: Standardwerte", () => {
  it("sind gueltig, eindeutig und decken die Arten der Statistik ab", () => {
    const types = DEFAULT_MATERIAL_PROFILES.map((entry) => entry.type);
    assert.equal(new Set(types.map((type) => type.toLowerCase())).size, types.length);
    for (const entry of DEFAULT_MATERIAL_PROFILES) {
      assert.ok(materialProfileSchema.safeParse(entry).success, entry.type);
    }
    for (const name of ["PolyLite PLA", "PETG HF", "PA6-CF", "TPU for AMS", "ASA", "PC Blend", "HIPS", "PVA", "PLA-CF", "PETG-CF", "ABS"]) {
      assert.ok(findMaterialProfile(mergeMaterialProfiles([]), materialTypeOf(name)), name);
    }
  });
});

describe("Materialeigenschaften: Pruefung der Eingaben", () => {
  const { type, ...values } = pla();
  assert.equal(type, "PLA");

  it("nimmt gueltige Werte an", () => {
    assert.ok(materialProfileValuesSchema.safeParse(values).success);
  });

  it("weist Bewertungen ausserhalb von 1 bis 5, Stufen ausserhalb von 0 bis 2 und Nicht-Zahlen ab", () => {
    for (const bad of [{ strength: 0 }, { strength: 6 }, { strength: 2.5 }, { strength: "3" }, { drying: 3 }, { odor: -1 }, { enclosure: "ja" }, { abrasive: 1 }]) {
      assert.equal(materialProfileValuesSchema.safeParse({ ...values, ...bad }).success, false, JSON.stringify(bad));
    }
  });

  it("weist unmoegliche Temperaturen und vertauschte Bereiche ab", () => {
    for (const bad of [{ nozzleMinC: 50 }, { nozzleMaxC: 900 }, { bedMaxC: 200 }, { nozzleMinC: 300, nozzleMaxC: 200 }, { bedMinC: 90, bedMaxC: 60 }]) {
      assert.equal(materialProfileValuesSchema.safeParse({ ...values, ...bad }).success, false, JSON.stringify(bad));
    }
  });

  it("begrenzt den Text und die Bezeichnung der Art (kein Markup, keine Steuerzeichen)", () => {
    assert.equal(materialProfileValuesSchema.safeParse({ ...values, useCases: "x".repeat(201) }).success, false);
    for (const bad of ["", "   ", "<script>", "PLA\nPETG", "a".repeat(61), "-PLA", "PLA;DROP"]) {
      assert.equal(materialProfileTypeSchema.safeParse(bad).success, false, JSON.stringify(bad));
    }
    for (const good of ["PA (Nylon)", "PLA-CF", "Filaflex 95A", "PC/ABS"]) {
      assert.equal(materialProfileTypeSchema.safeParse(good).success, true, good);
    }
  });
});

describe("Materialeigenschaften: Standard und Aenderungen zusammenfuehren", () => {
  it("liefert alle Standardwerte alphabetisch und als nicht geaendert", () => {
    const entries = mergeMaterialProfiles([]);
    assert.equal(entries.length, DEFAULT_MATERIAL_PROFILES.length);
    assert.deepEqual(entries.map((entry) => entry.type), [...entries.map((entry) => entry.type)].sort((a, b) => a.localeCompare(b, "de", { sensitivity: "base", numeric: true })));
    assert.ok(entries.every((entry) => entry.builtIn && !entry.customized));
  });

  it("ein gespeicherter Eintrag ersetzt den Standard (auch bei anderer Gross-/Kleinschreibung); eine neue Art kommt dazu", () => {
    const entries = mergeMaterialProfiles([{ ...pla(), type: "pla", strength: 5 }, { ...pla(), type: "Silk Spezial" }]);
    const changed = findMaterialProfile(entries, "PLA");
    assert.equal(changed?.strength, 5);
    assert.deepEqual([changed?.builtIn, changed?.customized], [true, true]);
    assert.equal(entries.filter((entry) => entry.type.toLowerCase() === "pla").length, 1);
    const added = findMaterialProfile(entries, "Silk Spezial");
    assert.deepEqual([added?.builtIn, added?.customized], [false, true]);
    assert.equal(entries.length, DEFAULT_MATERIAL_PROFILES.length + 1);
  });

  it("nennt Materialarten ohne Profil, jede nur einmal und alphabetisch", () => {
    const entries = mergeMaterialProfiles([]);
    assert.deepEqual(typesWithoutProfile(["PolyLite PLA", "Zebra Spezial", "Alpha Mix", "Zebra Spezial", "<b>x</b>"], entries), ["Alpha Mix", "Zebra Spezial"]);
  });
});

describe("Materialeigenschaften: bester Wert", () => {
  it("hebt den hoechsten Wert hervor, bei Gleichstand aller nichts", () => {
    assert.deepEqual(bestRatingColumns([3, 5, 4]), [false, true, false]);
    assert.deepEqual(bestRatingColumns([4, 4, 2]), [true, true, false]);
    assert.deepEqual(bestRatingColumns([3, 3, 3]), [false, false, false]);
    assert.deepEqual(bestRatingColumns([2, 4]), [false, true]);
  });
});

describe("Materialeigenschaften: Temperatur zur Hitzebestaendigkeit", () => {
  const values = Object.fromEntries(Object.entries(pla()).filter(([key]) => key !== "type" && key !== "heatResistanceC"));

  it("hat jede Standardart", () => {
    for (const entry of DEFAULT_MATERIAL_PROFILES) {
      assert.ok(Number.isInteger(entry.heatResistanceC), entry.type);
    }
  });

  it("darf fehlen oder leer sein, sonst nur ganze Grad von 30 bis 400", () => {
    assert.equal(materialProfileValuesSchema.parse(values).heatResistanceC, null);
    assert.equal(materialProfileValuesSchema.parse({ ...values, heatResistanceC: null }).heatResistanceC, null);
    for (const bad of [29, 401, 87.5, "87"]) {
      assert.equal(materialProfileValuesSchema.safeParse({ ...values, heatResistanceC: bad }).success, false, JSON.stringify(bad));
    }
  });

  it("ein gespeicherter Eintrag ohne Wert behaelt den Standard, eine eigene Art bleibt ohne; ein eigener Wert gilt", () => {
    const entries = mergeMaterialProfiles([
      { ...pla(), heatResistanceC: null },
      { ...pla(), type: "Silk Spezial", heatResistanceC: null }
    ]);
    assert.equal(findMaterialProfile(entries, "PLA")?.heatResistanceC, 57);
    assert.equal(findMaterialProfile(entries, "Silk Spezial")?.heatResistanceC, null);
    assert.equal(findMaterialProfile(mergeMaterialProfiles([{ ...pla(), heatResistanceC: 65 }]), "PLA")?.heatResistanceC, 65);
  });
});
