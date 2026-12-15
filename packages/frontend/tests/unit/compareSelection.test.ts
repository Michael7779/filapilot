import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mergeMaterialProfiles, type SpoolWithRelations } from "@filapilot/shared";
import { countOf, defaultSelection, normalizeSelection, optionsForSlot, setSlot, stockCounts } from "../../src/lib/compareSelection.js";

const entries = mergeMaterialProfiles([]);
const spool = (materialName: string, archived = false): SpoolWithRelations => ({ materialName, archivedAt: archived ? new Date() : null }) as SpoolWithRelations;

describe("Vergleich: Spulen je Materialart", () => {
  it("zaehlt nicht archivierte Spulen je Art, Namen wie 'PolyLite PLA' zaehlen als PLA", () => {
    const counts = stockCounts([spool("PolyLite PLA"), spool("PLA Silk"), spool("PETG HF"), spool("PETG", true), spool("TPU for AMS")]);
    assert.equal(countOf(counts, "PLA"), 2);
    assert.equal(countOf(counts, "pla"), 2);
    assert.equal(countOf(counts, "PETG"), 1);
    assert.equal(countOf(counts, "TPU"), 1);
    assert.equal(countOf(counts, "ABS"), 0);
  });
});

describe("Vergleich: Vorgabe der Auswahl", () => {
  it("nimmt die drei Arten mit den meisten Spulen", () => {
    const counts = stockCounts([spool("PLA"), spool("PLA"), spool("PLA"), spool("TPU"), spool("TPU"), spool("ASA"), spool("PC")]);
    assert.deepEqual(defaultSelection(entries, counts), ["PLA", "TPU", "ASA"]);
  });

  it("fuellt ohne Spulen mit PLA, PETG, ABS auf, mit einer Spule zuerst deren Art", () => {
    assert.deepEqual(defaultSelection(entries, new Map()), ["PLA", "PETG", "ABS"]);
    assert.deepEqual(defaultSelection(entries, stockCounts([spool("PC")])), ["PC", "PLA", "PETG"]);
  });
});

describe("Vergleich: gespeicherte Auswahl pruefen", () => {
  const none = new Map<string, number>();

  it("uebernimmt gueltige Arten, auch in anderer Schreibweise", () => {
    assert.deepEqual(normalizeSelection(["pla", "PETG", null], entries, none), ["PLA", "PETG", null]);
  });

  it("verwirft Unbekanntes, Doppelte und Nicht-Texte; die erste Spalte rueckt nach", () => {
    assert.deepEqual(normalizeSelection(["Gibtsnicht", "PETG", "petg"], entries, none), ["PETG", null, null]);
    assert.deepEqual(normalizeSelection([1, {}, "ABS"], entries, none), ["ABS", null, null]);
    assert.deepEqual(normalizeSelection(["PLA", "PETG", "ABS", "TPU", "PC"], entries, none), ["PLA", "PETG", "ABS"]);
  });

  it("faellt auf die Vorgabe zurueck, wenn nichts Brauchbares gespeichert ist", () => {
    for (const bad of [null, undefined, "PLA", 5, {}, [], [null, null], ["x"]]) {
      assert.deepEqual(normalizeSelection(bad, entries, none), ["PLA", "PETG", "ABS"], JSON.stringify(bad));
    }
  });
});

describe("Vergleich: Dropdowns", () => {
  it("bietet jede Art nur einmal an und sortiert alphabetisch", () => {
    const selection = ["PLA", "PETG", null];
    const third = optionsForSlot(2, selection, entries, "de").map((entry) => entry.type);
    assert.ok(!third.includes("PLA") && !third.includes("PETG"));
    assert.deepEqual(third, [...third].sort((a, b) => a.localeCompare(b, "de", { sensitivity: "base", numeric: true })));
    const first = optionsForSlot(0, selection, entries, "de").map((entry) => entry.type);
    assert.ok(first.includes("PLA") && !first.includes("PETG"));
  });

  it("setzt eine Art in die Spalte, nimmt sie anderswo weg und laesst die erste Spalte nie leer", () => {
    assert.deepEqual(setSlot(["PLA", "PETG", null], 2, "ABS"), ["PLA", "PETG", "ABS"]);
    assert.deepEqual(setSlot(["PLA", "PETG", "ABS"], 2, "PLA"), ["ABS", "PETG", "PLA"]);
    assert.deepEqual(setSlot(["PLA", null, null], 2, "PLA"), ["PLA", null, null]);
    assert.deepEqual(setSlot(["PLA", "PETG", null], 2, "PETG"), ["PLA", null, "PETG"]);
    assert.deepEqual(setSlot(["PLA", "PETG", "ABS"], 1, null), ["PLA", null, "ABS"]);
    assert.deepEqual(setSlot(["PLA", "PETG", "ABS"], 0, null), ["PLA", "PETG", "ABS"]);
    assert.deepEqual(setSlot(["PLA", null, null], 7, "ABS"), ["PLA", null, null]);
  });
});
