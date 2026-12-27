import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { recognizeSpool, type SeenSpool, type StockSpool } from "../../src/services/spoolRecognition.js";

const seen: SeenSpool = { manufacturerId: "bambu", materialName: "ASA Aero", typeName: "ASA", colorHex: "#F5F1DD", colorName: "Weiß" };

const spool = (id: string, over: Partial<StockSpool> = {}): StockSpool => ({
  id,
  inventoryId: "lager",
  manufacturerId: "bambu",
  manufacturerName: "Bambu Lab",
  materialName: "ASA Aero",
  colorName: "Weiß",
  colorHex: "#F5F1DD",
  location: null,
  purchasedAt: null,
  purchasePriceCents: null,
  openedAt: null,
  initialWeightG: 1000,
  remainingWeightG: 1000,
  ...over
});

const ids = (spools: { id: string }[]): string[] => spools.map((entry) => entry.id);

describe("Spulen-Erkennung", () => {
  it("schlaegt gleiche Rollen alle vor, ungeoeffnete zuerst, als sichere Treffer", () => {
    const { likely } = recognizeSpool([spool("marked", { openedAt: new Date() }), spool("a"), spool("b")], seen);
    assert.deepEqual(likely.map((entry) => [entry.id, entry.exact]), [["a", true], ["b", true], ["marked", true]]);
  });

  it("erkennt die Spule am Farbnamen, auch wenn der Farbwert weit abweicht oder fehlt", () => {
    const { likely } = recognizeSpool([spool("hexfern", { colorHex: "#C0A070" }), spool("ohnehex", { colorHex: null })], seen);
    assert.deepEqual(likely.map((entry) => entry.exact), [true, true]);
  });

  it("nimmt eine angebrochene, nicht verbundene Spule gleicher Farbe mit, aber nicht als sicheren Treffer", () => {
    const { likely } = recognizeSpool([spool("half", { openedAt: new Date(), remainingWeightG: 500 })], seen);
    assert.deepEqual(likely.map((entry) => [entry.id, entry.exact]), [["half", false]]);
  });

  it("findet dieselbe Art unter anderem Materialnamen bei gleicher Farbe", () => {
    const { likely } = recognizeSpool([spool("asa", { materialName: "ASA" })], seen);
    assert.deepEqual(likely.map((entry) => [entry.id, entry.exact]), [["asa", false]]);
  });

  it("bietet jede andere unbenutzte Spule zur freien Wahl an - nie eine angebrochene fremde", () => {
    const stock = [
      spool("rot", { colorHex: "#FF0000", colorName: "Rot" }),
      spool("andererHersteller", { manufacturerId: "x" }),
      spool("angebrochen", { colorHex: "#FF0000", colorName: "Rot", openedAt: new Date(), remainingWeightG: 400 })
    ];
    const { likely, others } = recognizeSpool(stock, seen);
    assert.deepEqual([ids(likely), ids(others)], [[], ["rot", "andererHersteller"]]);
  });

  it("findet ohne bekannten Hersteller keine Vorschlaege, laesst aber jede unbenutzte Spule waehlbar", () => {
    const { likely, others } = recognizeSpool([spool("a")], { ...seen, manufacturerId: null });
    assert.deepEqual([ids(likely), ids(others)], [[], ["a"]]);
  });
});
