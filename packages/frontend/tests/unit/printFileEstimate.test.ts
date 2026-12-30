import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { estimateFilaments, needsExtraMargin, verdictFor } from "../../src/lib/printFile/estimate.js";
import { readModelFile, type ModelFile } from "../../src/lib/printFile/readModelFile.js";
import { binaryStl, boxTriangles, tableTriangles, type Triangle } from "../helpers/mesh.js";

const stl = (triangles: Triangle[]): Promise<ModelFile> => readModelFile(new File([binaryStl(triangles)], "teil.stl"));

const grams = (model: ModelFile, walls = 2, infillPercent = 15): number =>
  estimateFilaments(model, null, { type: "PETG", walls, infillPercent })[0]?.grams ?? 0;

// Vergleichswerte: Bambu Studio 2.9.2, P1S, 0,20 mm Standard, PETG Basic
const within = (actual: number, expected: number, share = 0.2): void =>
  assert.ok(Math.abs(actual - expected) <= expected * share, `${actual} g statt etwa ${expected} g`);

describe("Schaetzung aus dem Netz", () => {
  it("trifft Wuerfel, Platte und Klotz ungefaehr wie der Slicer", async () => {
    within(grams(await stl(boxTriangles(30, 30, 30))), 10.51);
    within(grams(await stl(boxTriangles(30, 30, 30)), 4, 40), 17.48);
    within(grams(await stl(boxTriangles(100, 100, 2))), 20.91);
    within(grams(await stl(boxTriangles(100, 100, 50))), 124.04);
    within(grams(await stl(boxTriangles(8, 8, 80))), 3.42);
  });

  it("nennt das gewaehlte Material, ohne Farbe", async () => {
    const [filament] = estimateFilaments(await stl(boxTriangles(30, 30, 30)), null, { type: "PETG", walls: 2, infillPercent: 15 });
    assert.equal(filament?.type, "PETG");
    assert.equal(filament?.colorHex, null);
  });

  it("verlangt mehr Abstand, wenn Stuetzen noetig werden", async () => {
    assert.equal(needsExtraMargin(await stl(boxTriangles(30, 30, 30)), null), false);
    assert.equal(needsExtraMargin(await stl(tableTriangles()), null), true);
    // Ein Projekt ohne eingeschaltete Stuetzen verbraucht auch bei Ueberhaengen nichts extra
    const filaments = [{ slot: 1, type: "PETG", name: null, colorHex: null, density: 1.25 }];
    assert.equal(needsExtraMargin({ ...(await stl(tableTriangles())), source: "3mf", supports: false, filaments }, null), false);
    // Ohne Slicer-Angaben weiss man es nicht - dann zaehlt der Ueberhang
    assert.equal(needsExtraMargin({ ...(await stl(tableTriangles())), source: "3mf", supports: false }, null), true);
  });

  it("sagt nur bei deutlichem Abstand reicht oder reicht nicht", () => {
    assert.equal(verdictFor(100, 500, false), "clear");
    assert.equal(verdictFor(100, 130, false), "tight");
    assert.equal(verdictFor(100, 100, false), "tight");
    assert.equal(verdictFor(100, 60, false), "short");
    // Mit Stuetzen genuegt derselbe Vorrat nicht mehr fuer "reicht deutlich"
    assert.equal(verdictFor(100, 200, false), "clear");
    assert.equal(verdictFor(100, 200, true), "tight");
    // Kleine Teile: ein paar Gramm Reserve bleiben immer
    assert.equal(verdictFor(2, 5, false), "tight");
  });
});
