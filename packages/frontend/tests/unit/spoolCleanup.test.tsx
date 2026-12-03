import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { preselectDuplicates, type CleanupCandidate, type CleanupRow } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { SpoolCleanupList } from "../../src/components/SpoolCleanupList.js";

const option = (spoolId: string, colorName: string, closeColor = true) => ({ spoolId, colorName, closeColor });

describe("Vorauswahl moeglicher Doppelter", () => {
  it("verteilt gleiche Rollen der Reihe nach, jede nur einmal, danach nichts mehr", () => {
    const rolls = [option("a", "Schwarz"), option("b", "schwarz ")];
    const result = preselectDuplicates([
      { key: "c1", options: rolls },
      { key: "c2", options: rolls },
      { key: "c3", options: rolls }
    ]);
    assert.deepEqual(result.get("c1"), { kind: "spool", spoolId: "a" });
    assert.deepEqual(result.get("c2"), { kind: "spool", spoolId: "b" });
    assert.deepEqual(result.get("c3"), { kind: "none" });
  });

  it("raet nicht zwischen verschieden benannten Farben und ignoriert unaehnliche", () => {
    const result = preselectDuplicates([
      { key: "c1", options: [option("a", "Schwarz"), option("b", "Dunkelgrau")] },
      { key: "c2", options: [option("c", "Weiss", false)] }
    ]);
    assert.deepEqual(result.get("c1"), { kind: "unsure" });
    assert.deepEqual(result.get("c2"), { kind: "none" });
  });
});

const spool = { colorHex: "#000000", initialWeightG: 1000, remainingWeightG: 1000, purchasedAt: null, purchasePriceCents: null, location: null };

const candidate = (spoolId: string, colorName: string, extra: Partial<CleanupCandidate> = {}): CleanupCandidate => ({
  ...spool,
  spoolId,
  colorName,
  createdAt: "2026-11-02T10:00:00.000Z",
  closeColor: true,
  ...extra
});

const row = (spoolId: string, candidates: CleanupCandidate[]): CleanupRow => ({
  cloud: { ...spool, spoolId, colorName: "Black", label: "Bambu Lab PLA Basic " + spoolId, createdAt: "2026-12-01T10:00:00.000Z", remainingWeightG: 800 },
  candidates
});

const render = (rows: CleanupRow[], choices: Record<string, string> = {}): string =>
  renderToStaticMarkup(<SpoolCleanupList rows={rows} choices={choices} onChoose={() => undefined} />);

describe("Bestand aufraeumen: Liste", () => {
  it("zeigt die Cloud-Spule mit Restgewicht und beschreibt jede ungeoeffnete Spule unterscheidbar", () => {
    const html = render([row("c1", [candidate("a", "Schwarz", { purchasedAt: "2026-11-01T00:00:00.000Z", purchasePriceCents: 1999, location: "Regal A" })])]);
    assert.match(html, /Bambu Lab PLA Basic c1/);
    assert.match(html, /800 g von 1000 g/);
    assert.match(html, /Gehört zu/);
    assert.match(html, /<option value="" selected="">Nicht zusammenführen<\/option>/);
    assert.match(html, /Schwarz · gleiche Farbe · gekauft 01\.11\.2026 · 19,99\s€ · Regal A · angelegt 02\.11\.2026/);
  });

  it("bietet eine schon gewaehlte Spule in anderen Zeilen nicht mehr an und sortiert die Auswahl alphabetisch", () => {
    const candidates = [candidate("z", "Zinnober"), candidate("a", "Anthrazit")];
    const html = render([row("c1", candidates), row("c2", candidates)], { c1: "z" });
    assert.equal(html.match(/value="z"/g)?.length, 1);
    assert.equal(html.match(/value="a"/g)?.length, 2);
    assert.ok(html.indexOf('value="a"') < html.indexOf('value="z"'));
  });
});
