import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_SPOOL_FILTER, colorFamilyOfHex, colorFamilyOfWord, filterSpools, type SpoolWithRelations } from "@filapilot/shared";

function spool(over: Partial<SpoolWithRelations>): SpoolWithRelations {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    materialId: "00000000-0000-4000-8000-000000000002",
    manufacturerId: "m1",
    inventoryId: "inv1",
    colorName: "Schwarz",
    colorHex: null,
    colorHex2: null,
    initialWeightG: 1000,
    remainingWeightG: 500,
    photoUrl: null,
    purchasePriceCents: null,
    purchasedAt: null,
    location: null,
    archivedAt: null,
    archiveReason: null,
    createdAt: new Date("2026-01-01"),
    lastModifiedAt: null,
    materialName: "PLA Basic",
    manufacturerName: "Bambu Lab",
    inventoryName: null,
    note: null,
    ...over
  } as SpoolWithRelations;
}

const find = (list: SpoolWithRelations[], search: string): string[] => filterSpools(list, { ...EMPTY_SPOOL_FILTER, search }, 0.15).map((s) => s.colorName);

describe("Farbfamilie aus dem Farbwert", () => {
  const cases: [string, string][] = [
    ["#757575", "grau"], ["#9B9EA0", "grau"], ["#43403D", "grau"], ["#C8C8C4", "grau"],
    ["#000000", "schwarz"], ["#1A1A1A", "schwarz"], ["#FFFFFF", "weiss"], ["#F7F3F0", "weiss"],
    ["#DE4343", "rot"], ["#BB3D43", "rot"], ["#F99963", "orange"], ["#F7D959", "gelb"], ["#61C680", "gruen"], ["#68724D", "gruen"],
    ["#00B1B7", "tuerkis"], ["#56B7E6", "blau"], ["#042F56", "blau"], ["#AE96D4", "lila"], ["#E8AFCF", "rosa"],
    ["#4D3324", "braun"], ["#7D6556", "braun"], ["#CBC6B8", "beige"], ["#D3B7A7", "beige"]
  ];
  for (const [hex, family] of cases) {
    it(`${hex} ist ${family}`, () => {
      assert.equal(colorFamilyOfHex(hex), family);
    });
  }

  it("ohne lesbaren Farbwert keine Familie", () => {
    assert.equal(colorFamilyOfHex(null), null);
    assert.equal(colorFamilyOfHex("kein Hex"), null);
  });

  it("Suchwoerter: deutsch, englisch, mit Umlaut oder ae/ue-Schreibweise", () => {
    assert.equal(colorFamilyOfWord("grau"), "grau");
    assert.equal(colorFamilyOfWord("gray"), "grau");
    assert.equal(colorFamilyOfWord("GREY"), "grau");
    assert.equal(colorFamilyOfWord("grün"), "gruen");
    assert.equal(colorFamilyOfWord("gruen"), "gruen");
    assert.equal(colorFamilyOfWord("weiß"), "weiss");
    assert.equal(colorFamilyOfWord("purple"), "lila");
    assert.equal(colorFamilyOfWord("pla"), null);
  });
});

describe("Spulensuche: Freitext", () => {
  const list = [
    spool({ materialName: "PLA Matte", colorName: "Nardo-Grau", colorHex: "#757575" }),
    spool({ materialName: "PLA Basic", colorName: "Silbergrau", colorHex: "#A6A9AA" }),
    spool({ materialName: "PLA Matte", colorName: "Eigener Name", colorHex: "#9B9EA0" }),
    spool({ materialName: "PETG HF", colorName: "Grau", colorHex: "#8C8C88" }),
    spool({ materialName: "PLA Matte", colorName: "Zitronengelb", colorHex: "#F7D959" }),
    spool({ materialName: "PLA Basic", colorName: "Jade-Weiß", colorHex: "#FFFFFF" }),
    spool({ materialName: "PLA Basic", colorName: "Grün", colorHex: "#00AE42", colorHex2: "#9B9EA0" })
  ];

  it("\"PLA grau\" findet PLA und PLA Matte in allem, was grau ist - auch wenn der Name kein Grau enthaelt", () => {
    assert.deepEqual(find(list, "PLA grau"), ["Nardo-Grau", "Silbergrau", "Eigener Name", "Grün"]);
  });

  it("die Reihenfolge der Woerter ist egal, englische Farbwoerter gelten auch", () => {
    assert.deepEqual(find(list, "grau PLA"), find(list, "PLA grau"));
    assert.deepEqual(find(list, "pla gray"), find(list, "PLA grau"));
  });

  it("Umlaute und ae/ue/ss-Schreibweise sind gleichwertig", () => {
    assert.deepEqual(find(list, "gruen"), ["Grün"]);
    assert.deepEqual(find(list, "grün"), ["Grün"]);
    assert.deepEqual(find(list, "weiss"), ["Jade-Weiß"]);
    assert.deepEqual(find(list, "weiß"), ["Jade-Weiß"]);
  });

  it("andere Farben und Materialien werden nicht mitgefunden", () => {
    assert.deepEqual(find(list, "PETG grau"), ["Grau"]);
    assert.deepEqual(find(list, "gelb"), ["Zitronengelb"]);
    assert.deepEqual(find(list, "pla rot"), []);
  });

  it("ein Tippfehler bei laengeren Woertern wird verziehen, bei kurzen nicht", () => {
    assert.deepEqual(find(list, "zitronengeld"), ["Zitronengelb"]);
    assert.deepEqual(find(list, "nardo-grua"), ["Nardo-Grau"]);
    assert.deepEqual(find(list, "pta"), []);
  });

  it("ohne Suchtext bleibt alles", () => {
    assert.equal(find(list, "   ").length, list.length);
  });
});
