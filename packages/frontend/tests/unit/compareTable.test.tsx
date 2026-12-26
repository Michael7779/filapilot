import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { mergeMaterialProfiles, type MaterialProfileEntry } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { CompareTable, type CompareSlot } from "../../src/components/CompareTable.js";

const entries = mergeMaterialProfiles([]);
const entry = (type: string): MaterialProfileEntry => {
  const found = entries.find((candidate) => candidate.type === type);
  assert.ok(found, type);
  return found;
};
const nothing = (): void => undefined;
const highlighted = (row: string | undefined): number => (row?.match(/bg-\[var\(--color-accent-bg\)\]/g) ?? []).length;
const heatRow = (html: string): string => html.split("<tr").find((row) => row.includes("Hitzebeständigkeit")) ?? "";
const render = (types: (string | null)[], counts = new Map<string, number>()): string => {
  const slots: CompareSlot[] = types.map((type) => ({ selected: type ? entry(type) : null, options: entries }));
  return renderToStaticMarkup(<CompareTable slots={slots} counts={counts} onChange={nothing} />);
};

describe("Vergleichstabelle", () => {
  it("zeigt drei Dropdowns, die ersten beiden Spalten ohne 'keine', Zeilen und Werte der gewaehlten Arten", () => {
    const html = render(["PLA", "PETG", "ASA"]);
    assert.equal((html.match(/<select/g) ?? []).length, 3);
    assert.ok(html.includes("Druckbarkeit"));
    assert.ok(html.includes("190–220 °C"));
    assert.ok(html.includes("230–260 °C"));
    assert.ok(html.includes("Außenbereich, Auto, Garten"));
    assert.equal((html.match(/value=""/g) ?? []).length, 2, "nur die Spalten 2 und 3 bieten 'keine' an");
  });

  it("hinterlegt den besten Wert einer Zeile und nichts, wenn alle gleich sind", () => {
    const html = render(["PLA", "PETG", null]);
    // Druckbarkeit: PLA 5 gegen PETG 4 -> genau eine Zelle hinterlegt; Festigkeit PLA 3 gegen PETG 4 -> PETG
    const rows = html.split("<tr").filter((row) => row.includes("Druckbarkeit") || row.includes("Festigkeit"));
    assert.equal(highlighted(rows.find((row) => row.includes("Druckbarkeit"))), 1);
    const same = render(["PLA", "PLA-CF", null]).split("<tr").find((row) => row.includes("Flexibilität"));
    assert.equal(highlighted(same), 0);
  });

  it("nennt bei der Hitzebestaendigkeit die Temperatur und hinterlegt danach den besten Wert", () => {
    const row = heatRow(render(["ABS", "PETG", "ASA"]));
    for (const text of ["bis ca. 87 °C", "bis ca. 71 °C", "bis ca. 100 °C"]) {
      assert.ok(row.includes(text), text);
    }
    // ABS und ASA haben gleich viele Balken, ASA haelt aber mehr aus
    assert.equal(highlighted(row), 1);
  });

  it("zeigt ohne Temperatur nur die Balken und vergleicht dann nach der Bewertung", () => {
    const own: MaterialProfileEntry = { ...entry("ABS"), type: "Eigene", heatResistanceC: null };
    const slots: CompareSlot[] = [own, entry("ASA"), entry("PLA")].map((selected) => ({ selected, options: [selected] }));
    const row = heatRow(renderToStaticMarkup(<CompareTable slots={slots} counts={new Map()} onChange={nothing} />));
    assert.equal((row.match(/bis ca\./g) ?? []).length, 2);
    assert.equal(highlighted(row), 2);
  });

  it("warnt bei Nachteilen und zeigt den Lagerbestand", () => {
    const html = render(["PLA", "ASA", null], new Map([["pla", 12]]));
    assert.ok(html.includes("Stark"), "ASA riecht stark");
    assert.ok(html.includes("text-[var(--color-warning)]"));
    assert.ok(html.includes(">12<"));
    assert.ok(html.includes("keine"));
  });

  it("gibt kein Markup aus eigenen Texten ungeschuetzt aus", () => {
    const evil: MaterialProfileEntry = { ...entry("PLA"), type: "Eigene", useCases: "<img src=x onerror=alert(1)>" };
    const html = renderToStaticMarkup(<CompareTable slots={[{ selected: evil, options: [evil] }]} counts={new Map()} onChange={nothing} />);
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("&lt;img src=x"));
  });
});
