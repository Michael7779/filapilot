import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { mergeMaterialProfiles, type MaterialProfileEntry } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { MaterialProfileSummary } from "../../src/components/MaterialProfileSummary.js";
import { profileHints } from "../../src/lib/profileHints.js";

const entry = (type: string): MaterialProfileEntry => {
  const found = mergeMaterialProfiles([]).find((candidate) => candidate.type === type);
  assert.ok(found, type);
  return found;
};
const render = (profile: MaterialProfileEntry): string =>
  renderToStaticMarkup(
    <MemoryRouter>
      <MaterialProfileSummary profile={profile} />
    </MemoryRouter>
  );

describe("Eigenschaften in der Spulenansicht", () => {
  it("zeigt Titel, alle Bewertungen, Temperaturen, Einsatzzwecke und den Link zum Vergleich mit der Art", () => {
    const html = render(entry("PETG"));
    assert.ok(html.includes("Eigenschaften von PETG"));
    for (const label of ["Druckbarkeit", "Festigkeit", "Zähigkeit", "Hitzebeständigkeit", "Flexibilität", "Wetterfestigkeit (UV)"]) {
      assert.ok(html.includes(label), label);
    }
    assert.equal((html.match(/role="img"/g) ?? []).length, 6);
    assert.ok(html.includes("Düse 230–260 °C · Bett 70–80 °C"));
    assert.ok(html.includes("bis ca. 71 °C"));
    assert.ok(!render({ ...entry("PETG"), heatResistanceC: null }).includes("bis ca."));
    assert.ok(html.includes("Halterungen, mechanische Teile, draußen"));
    assert.match(html, /href="\/vergleich\?typ=PETG"/);
  });

  it("kodiert die Art im Link (Leerzeichen, Klammern) und gibt eigenen Text nicht als Markup aus", () => {
    assert.match(render(entry("PA (Nylon)")), /href="\/vergleich\?typ=PA%20\(Nylon\)"/);
    const html = render({ ...entry("PLA"), type: "Eigene", useCases: "<img src=x onerror=alert(1)>" });
    assert.ok(!html.includes("<img src=x"));
    assert.ok(html.includes("&lt;img src=x"));
  });

  it("ist zugeklappt (details ohne open) und blendet leere Einsatzzwecke aus", () => {
    const html = render({ ...entry("PLA"), useCases: "" });
    assert.ok(html.includes("<details"));
    assert.ok(!html.includes("<details open"));
    assert.ok(!html.includes("Gut für"));
  });
});

describe("Hinweise zu einer Materialart", () => {
  it("PLA: ohne Gehaeuse druckbar und sonst keine Nachteile", () => {
    assert.deepEqual(profileHints(entry("PLA")).map((hint) => [hint.key, hint.warn]), [["enclosure", false]]);
  });

  it("ASA: Gehaeuse, Trocknen empfohlen (nicht gelb), starker Geruch und Verzug (gelb)", () => {
    const hints = profileHints(entry("ASA"));
    assert.deepEqual(hints.map((hint) => [hint.key, hint.warn]), [["enclosure", true], ["drying", false], ["odor", true], ["warping", true]]);
  });

  it("PA-CF: gehaertete Duese und wichtiges Trocknen sind Nachteile", () => {
    const hints = profileHints(entry("PA-CF"));
    assert.ok(hints.some((hint) => hint.key === "abrasive" && hint.warn));
    assert.ok(hints.some((hint) => hint.key === "drying" && hint.warn));
  });
});
