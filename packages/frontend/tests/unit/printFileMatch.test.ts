import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SpoolWithRelations } from "@filapilot/shared";
import { candidateSpools, checkFilaments, filamentsOfPlates } from "../../src/lib/printFile/matchSpools.js";
import type { FileFilament } from "../../src/lib/printFile/readPrintFile.js";

const spool = (id: string, values: Partial<SpoolWithRelations> = {}): SpoolWithRelations =>
  ({
    id,
    inventoryId: "a",
    manufacturerId: "bambu",
    materialId: values.materialName ?? "PLA Basic",
    materialName: "PLA Basic",
    colorName: "Weiß",
    colorHex: "#FFFFFF",
    remainingWeightG: 500,
    openedAt: null,
    archivedAt: null,
    ...values
  }) as SpoolWithRelations;

const filament = (values: Partial<FileFilament> = {}): FileFilament => ({
  slot: 1,
  type: "PLA",
  name: "Bambu PLA Basic",
  colorHex: "#FFFFFF",
  grams: 100,
  ...values
});

const ids = (spools: readonly SpoolWithRelations[]): string[] => spools.map((entry) => entry.id);

describe("Passende Spulen zu einem Filament der Druckdatei", () => {
  it("nimmt nur dieselbe Materialart, nie archivierte oder leere Spulen", () => {
    const spools = [
      spool("pla"),
      spool("petg", { materialName: "PETG HF" }),
      spool("alt", { archivedAt: new Date() }),
      spool("leer", { remainingWeightG: 0 })
    ];
    assert.deepEqual(ids(candidateSpools(filament(), spools)), ["pla"]);
  });

  it("stellt das gleiche Produkt vor die aehnlichere Farbe", () => {
    const spools = [spool("matte", { materialName: "PLA Matte" }), spool("basic", { colorHex: "#EEEEEE" })];
    assert.deepEqual(ids(candidateSpools(filament(), spools)), ["basic", "matte"]);
    assert.deepEqual(ids(candidateSpools(filament({ name: "Bambu PLA Matte" }), spools)), ["matte", "basic"]);
  });

  it("sortiert nach Farbe, dann ausreichend, angebrochen und kleinerem Rest", () => {
    const spools = [
      spool("schwarz", { colorHex: "#000000" }),
      spool("zuwenig", { remainingWeightG: 50 }),
      spool("voll", { remainingWeightG: 900 }),
      spool("halbvoll", { remainingWeightG: 400 }),
      spool("angebrochen", { remainingWeightG: 600, openedAt: new Date() }),
      spool("ohnefarbe", { colorHex: null })
    ];
    assert.deepEqual(ids(candidateSpools(filament(), spools)), ["angebrochen", "halbvoll", "voll", "zuwenig", "schwarz", "ohnefarbe"]);
  });

  it("findet ohne Angabe der Materialart nichts von selbst", () => {
    assert.deepEqual(candidateSpools(filament({ type: null, name: null }), [spool("pla")]), []);
  });
});

describe("Reicht das Filament?", () => {
  it("nennt den Rest danach oder die fehlende Menge", () => {
    const [enough, short] = checkFilaments([filament({ grams: 100.4 }), filament({ slot: 2, grams: 80 })], ["a", "b"], [
      spool("a"),
      spool("b", { colorName: "Rot", remainingWeightG: 30 })
    ]);
    assert.deepEqual(enough, { status: "enough", demandG: 100.4, restG: 399.6, shared: false });
    assert.deepEqual(short, { status: "short", demandG: 80, missingG: 50, shared: false, extraSpools: 0 });
  });

  it("rechnet mehrere Filamente aus derselben Spule zusammen", () => {
    const rows = checkFilaments([filament({ grams: 300 }), filament({ slot: 2, grams: 250 })], ["a", "a"], [spool("a")]);
    assert.deepEqual(rows[0], { status: "short", demandG: 550, missingG: 50, shared: true, extraSpools: 0 });
    assert.deepEqual(rows[1], rows[0]);
  });

  it("sagt, wie viele weitere Spulen desselben Filaments noetig sind", () => {
    const spools = [spool("a", { remainingWeightG: 40 }), spool("b", { remainingWeightG: 30 }), spool("c", { remainingWeightG: 200 })];
    const [row] = checkFilaments([filament({ grams: 250 })], ["a"], spools);
    assert.deepEqual(row, { status: "short", demandG: 250, missingG: 210, shared: false, extraSpools: 2 });
  });

  it("zaehlt Spulen nicht als Ersatz, die schon fuer ein anderes Filament gewaehlt sind", () => {
    const spools = [spool("a", { remainingWeightG: 40 }), spool("b", { remainingWeightG: 500 })];
    const [row] = checkFilaments([filament({ grams: 100 }), filament({ slot: 2, grams: 450 })], ["a", "b"], spools);
    assert.equal(row?.status === "short" ? row.extraSpools : -1, 0);
  });

  it("kennzeichnet Filamente ohne Spule", () => {
    assert.deepEqual(checkFilaments([filament()], [""], [spool("a")]), [{ status: "unassigned" }]);
  });
});

describe("Platten zusammenfassen", () => {
  const plates = [
    { number: 1, filaments: [filament({ grams: 10.1 }), filament({ slot: 3, type: "PETG", grams: 2 })] },
    { number: 2, filaments: [filament({ grams: 5.2 })] }
  ];

  it("addiert je Filament ueber alle Platten oder zeigt nur eine", () => {
    assert.deepEqual(filamentsOfPlates(plates, null).map((entry) => [entry.slot, entry.grams]), [[1, 15.3], [3, 2]]);
    assert.deepEqual(filamentsOfPlates(plates, 2).map((entry) => [entry.slot, entry.grams]), [[1, 5.2]]);
  });
});
