import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { preselectCleanup, preselectDuplicates, type CleanupCandidate, type CleanupRow } from "@filapilot/shared";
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

// Cloud-Spule mit eigenem Erscheinungstag und Rest
const seen = (spoolId: string, createdAt: string, remainingWeightG: number, candidates: CleanupCandidate[]): CleanupRow => {
  const base = row(spoolId, candidates);
  return { ...base, cloud: { ...base.cloud, createdAt, remainingWeightG } };
};
const stocked = (spoolId: string, extra: Partial<CleanupCandidate> = {}): CleanupCandidate => candidate(spoolId, "Jade-Weiss", { createdAt: "2026-10-20T09:00:00.000Z", ...extra });

describe("Bestand aufraeumen: Vorauswahl nach Zeit und Fuellstand", () => {
  it("ordnet alten Cloud-Spulen keine spaeter angelegten Lager-Spulen zu, die neue bekommt eine", () => {
    const stock = [stocked("a"), stocked("b")];
    const rows = [
      seen("alt1", "2026-10-02T08:00:00.000Z", 10, stock),
      seen("alt2", "2026-10-02T08:00:00.000Z", 40, stock),
      seen("neu", "2026-11-29T08:00:00.000Z", 990, stock)
    ];
    assert.deepEqual(preselectCleanup(rows), { neu: "a" });
  });

  it("richtet sich nach dem Kaufdatum, wenn eines eingetragen ist, und zaehlt denselben Tag mit", () => {
    const cloud = (candidates: CleanupCandidate[]): CleanupRow[] => [seen("c", "2026-10-02T08:00:00.000Z", 900, candidates)];
    assert.deepEqual(preselectCleanup(cloud([stocked("gekauft", { purchasedAt: "2026-09-28T00:00:00.000Z" })])), { c: "gekauft" });
    assert.deepEqual(preselectCleanup(cloud([stocked("spaeter", { createdAt: "2026-09-01T00:00:00.000Z", purchasedAt: "2026-10-05T00:00:00.000Z" })])), {});
    assert.deepEqual(preselectCleanup(cloud([stocked("heute", { createdAt: "2026-10-02T21:00:00.000Z" })])), { c: "heute" });
  });

  it("gibt bei zu wenigen Lager-Spulen zuerst den vollsten Cloud-Spulen eine", () => {
    const stock = [stocked("a")];
    const rows = [seen("halbleer", "2026-11-01T08:00:00.000Z", 200, stock), seen("voll", "2026-11-05T08:00:00.000Z", 960, stock)];
    assert.deepEqual(preselectCleanup(rows), { voll: "a" });
  });

  it("erklaert, warum nichts vorausgewaehlt wird, und warnt bei einer von Hand gewaehlten spaeteren Spule", () => {
    const rows = [seen("c1", "2026-10-02T08:00:00.000Z", 10, [stocked("a")])];
    assert.match(render(rows), /War schon in der Cloud, bevor/);
    assert.match(render(rows, { c1: "a" }), /Achtung: Diese Lager-Spule kam erst dazu/);
    assert.doesNotMatch(render([seen("c1", "2026-11-29T08:00:00.000Z", 990, [stocked("a")])], { c1: "a" }), /Achtung|War schon in der Cloud/);
  });
});
