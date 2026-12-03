import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  addBulkEntry,
  buildColorCandidates,
  changeBulkPackaging,
  parseBulkQuery,
  searchColorCandidates,
  type BulkSpoolEntry,
  type Material
} from "@filapilot/shared";
import "../../src/i18n/index.js";
import { BulkSpoolSearch } from "../../src/components/BulkSpoolSearch.js";

const material = (id: string, name: string, manufacturerId: string | null = "bambu"): Material => ({
  id,
  name,
  manufacturerId,
  printTempMinC: 190,
  printTempMaxC: 220,
  bedTempC: null,
  bedTempMaxC: null,
  densityGCm3: null,
  filamentDiameterMm: 1.75,
  priceRefillCents: null,
  priceWithSpoolCents: null
});

const materials = [material("basic", "PLA Basic"), material("matte", "PLA Matte"), material("abs", "ABS"), material("absgf", "ABS-GF"), material("petg", "PETG Basic"), material("generic", "PLA", null)];
const candidates = buildColorCandidates(materials, "bambu", "Bambu Lab");
const first = (query: string, owned: string[] = []): string => {
  const [hit] = searchColorCandidates(candidates, parseBulkQuery(query).terms, new Set(owned));
  return hit ? `${hit.materialName} ${hit.colorName}` : "";
};

describe("Schnellsuche der Mehrfach-Anlage", () => {
  it("liest eine vorangestellte Anzahl (1 bis 50), sonst eine Spule", () => {
    assert.deepEqual(parseBulkQuery("5 basic weiß"), { count: 5, terms: ["basic", "weiss"] });
    assert.deepEqual(parseBulkQuery("3x PLA Basic schwarz"), { count: 3, terms: ["pla", "basic", "schwarz"] });
    assert.deepEqual(parseBulkQuery("2 x matte"), { count: 2, terms: ["matte"] });
    assert.deepEqual(parseBulkQuery("3xabs"), { count: 3, terms: ["abs"] });
    assert.deepEqual(parseBulkQuery("abs schwarz"), { count: 1, terms: ["abs", "schwarz"] });
    assert.deepEqual(parseBulkQuery("999 abs").count, 50);
    assert.deepEqual(parseBulkQuery("  "), { count: 1, terms: [] });
  });

  it("findet die Beispiele einer Bestellung, auch mit 'weiss' statt 'weiß'", () => {
    assert.equal(first("pla basic schwarz"), "PLA Basic Schwarz");
    assert.equal(first("basic weiss", ["basic"]), "PLA Basic Jade-Weiß");
    assert.equal(first("abs schwarz"), "ABS Schwarz");
    assert.equal(first("matte aschgrau"), "PLA Matte Aschgrau");
    assert.equal(first("matte asch"), "PLA Matte Aschgrau");
  });

  it("stellt Materialien, die man schon besitzt, nach vorn und bietet nur Materialien des Herstellers an", () => {
    assert.equal(first("basic schwarz", ["petg"]), "PETG Basic Schwarz");
    assert.ok(!candidates.some((candidate) => candidate.materialId === "generic"));
    assert.equal(first("gibtsnicht"), "");
    assert.deepEqual(searchColorCandidates(candidates, [], new Set()), []);
    assert.ok(searchColorCandidates(candidates, ["schwarz"], new Set()).length <= 8);
  });

  const entry: Omit<BulkSpoolEntry, "count"> = { manufacturerId: "bambu", materialId: "basic", isRefill: false, initialWeightG: 1000, colorName: "Schwarz", colorHex: "#000000" };

  it("fuegt mehrere auf einmal hinzu (hoechstens 50 je Zeile) und fuehrt beim Wechsel der Lieferform gleiche Zeilen zusammen", () => {
    const list = addBulkEntry(addBulkEntry([], entry, 3), { ...entry, isRefill: true }, 2);
    assert.deepEqual(list.map((item) => [item.isRefill, item.count]), [[false, 3], [true, 2]]);
    assert.equal(addBulkEntry(list, entry, 60)[0]?.count, 50);
    const merged = changeBulkPackaging(list, { ...entry }, true);
    assert.deepEqual(merged.map((item) => [item.isRefill, item.count]), [[true, 5]]);
  });

  it("zeigt ein beschriftetes Suchfeld", () => {
    const html = renderToStaticMarkup(<BulkSpoolSearch candidates={candidates} ownedMaterialIds={new Set()} onAdd={() => undefined} />);
    assert.match(html, /Spule suchen/);
    assert.match(html, /role="combobox"/);
  });
});
