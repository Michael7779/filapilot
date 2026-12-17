import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { mergeMaterialProfiles } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { FilamentAdvisor } from "../../src/components/FilamentAdvisor.js";
import { normalizeSelection } from "../../src/lib/compareSelection.js";
import { ADVISOR_PURPOSES, adviceTypes, advise, DEFAULT_ANSWERS, MIN_SCORE, exclusionOf, parseAnswers, scoreOf, type AdvisorAnswers } from "../../src/lib/filamentAdvisor.js";

const entries = mergeMaterialProfiles([]);
const entry = (type: string): (typeof entries)[number] => {
  const found = entries.find((candidate) => candidate.type === type);
  assert.ok(found, type);
  return found;
};
const everything: AdvisorAnswers = { ...DEFAULT_ANSWERS, enclosure: true, hardenedNozzle: true, dryer: true, smellOk: true };
const tops = (answers: AdvisorAnswers, counts = new Map<string, number>()): string[] => advise(entries, answers, counts).top.map((item) => item.entry.type);

describe("Auswahlhelfer: Ausschluss nach Ausstattung", () => {
  it("ohne Gehaeuse sind ABS/ASA/PA/PC raus, mit Gehaeuse nicht mehr wegen des Gehaeuses", () => {
    assert.equal(exclusionOf(entry("ASA"), DEFAULT_ANSWERS), "enclosure");
    assert.equal(exclusionOf(entry("ASA"), { ...DEFAULT_ANSWERS, enclosure: true }), "odor");
    assert.equal(exclusionOf(entry("ASA"), everything), null);
  });

  it("Carbonfaser braucht die gehaertete Duese", () => {
    assert.equal(exclusionOf(entry("PETG-CF"), DEFAULT_ANSWERS), "abrasive");
    assert.equal(exclusionOf(entry("PETG-CF"), { ...DEFAULT_ANSWERS, hardenedNozzle: true }), null);
  });

  it("stark zu trocknende Arten (Nylon, PVA) brauchen einen Trockner", () => {
    const withBox = { ...DEFAULT_ANSWERS, enclosure: true, smellOk: true };
    assert.equal(exclusionOf(entry("PA (Nylon)"), withBox), "drying");
    assert.equal(exclusionOf(entry("PA (Nylon)"), { ...withBox, dryer: true }), null);
    assert.equal(exclusionOf(entry("PVA"), DEFAULT_ANSWERS), "drying");
  });

  it("jede ausgeschlossene Art taucht nur in der Ausschlussliste auf, nie in der Empfehlung", () => {
    const result = advise(entries, DEFAULT_ANSWERS, new Map(), 99);
    const ranked = new Set(result.top.map((item) => item.entry.type));
    assert.ok(result.excluded.length > 0);
    for (const item of result.excluded) {
      assert.ok(!ranked.has(item.entry.type), item.entry.type);
    }
    assert.ok(result.top.length + result.excluded.length <= entries.length);
  });
});

describe("Auswahlhelfer: Empfehlung je Zweck", () => {
  it("Deko: PLA zuerst", () => {
    assert.equal(tops({ ...DEFAULT_ANSWERS, purpose: "decor" })[0], "PLA");
  });

  it("Flexibel: TPU zuerst", () => {
    assert.equal(tops({ ...DEFAULT_ANSWERS, purpose: "flexible" })[0], "TPU");
  });

  it("Draussen ohne Gehaeuse: PETG (ASA ist ausgeschlossen); mit voller Ausstattung: ASA", () => {
    assert.equal(tops({ ...DEFAULT_ANSWERS, purpose: "outdoor" })[0], "PETG");
    assert.equal(tops({ ...everything, purpose: "outdoor" })[0], "ASA");
  });

  it("Belastbar mit voller Ausstattung: eine feste Art vor PLA", () => {
    const top = tops({ ...everything, purpose: "mechanical" });
    assert.ok(!top.includes("PLA"));
    assert.ok(["PC", "PA-CF", "PA (Nylon)"].includes(top[0] ?? ""));
  });

  it("neue Zwecke: Zahnraeder Nylon, Elektronikgehaeuse PC/PA-CF, steif PA-CF, stossfest Nylon, Spielzeug PETG", () => {
    assert.equal(tops({ ...everything, purpose: "gears" })[0], "PA (Nylon)");
    assert.ok(["PC", "PA-CF"].includes(tops({ ...everything, purpose: "electronics" })[0] ?? ""));
    assert.equal(tops({ ...everything, purpose: "stiff" })[0], "PA-CF");
    assert.equal(tops({ ...everything, purpose: "impact" })[0], "PA (Nylon)");
    assert.equal(tops({ ...DEFAULT_ANSWERS, purpose: "toys" })[0], "PETG");
  });

  it("jeder Zweck hat eine Gewichtung und liefert mit voller Ausstattung eine Empfehlung", () => {
    for (const purpose of ADVISOR_PURPOSES) {
      assert.ok(tops({ ...everything, purpose }).length > 0, purpose);
    }
  });

  it("liefert hoechstens drei, absteigend nach Punktzahl, Punkte zwischen 0 und 100", () => {
    const result = advise(entries, everything, new Map());
    assert.equal(result.top.length, 3);
    const scores = result.top.map((item) => item.score);
    assert.deepEqual([...scores].sort((a, b) => b - a), scores);
    for (const score of scores) {
      assert.ok(score >= 0 && score <= 100);
    }
  });

  it("bei Gleichstand gewinnt die Art mit mehr Spulen auf Lager", () => {
    const twins = entries.filter((candidate) => candidate.type === "PLA").flatMap((pla) => [pla, { ...pla, type: "PLA Zwilling" }]);
    const answers = { ...DEFAULT_ANSWERS, purpose: "decor" as const };
    assert.equal(advise(twins, answers, new Map([["pla zwilling", 4]])).top[0]?.entry.type, "PLA Zwilling");
    assert.equal(advise(twins, answers, new Map([["pla", 4]])).top[0]?.entry.type, "PLA");
  });

  it("Abzug fuer Trocknen und Geruch greift nur ohne Trockner bzw. Abzug", () => {
    const petg = entry("PETG");
    const base = { ...DEFAULT_ANSWERS, purpose: "decor" as const };
    assert.ok(scoreOf(petg, { ...base, dryer: true }) > scoreOf(petg, base));
  });

  it("Begruendung nennt nur Bewertungen des Zwecks ab 4 von 5, hoechstens zwei", () => {
    const first = advise(entries, { ...DEFAULT_ANSWERS, purpose: "decor" }, new Map()).top[0];
    assert.deepEqual(first?.reasons, [{ key: "printability", value: 5 }]);
    for (const item of advise(entries, everything, new Map()).top) {
      assert.ok(item.reasons.length <= 2);
    }
  });

  it("schwache Treffer unter der Mindestpassung werden nicht als Empfehlung aufgefuellt", () => {
    const result = advise(entries, DEFAULT_ANSWERS, new Map());
    assert.deepEqual(tops(DEFAULT_ANSWERS), ["PLA", "PETG"]);
    for (const item of result.top) {
      assert.ok(item.score >= MIN_SCORE);
    }
    assert.ok(scoreOf(entry("TPU"), DEFAULT_ANSWERS) < MIN_SCORE);
  });

  it("ohne passende Art bleibt die Empfehlung leer", () => {
    assert.deepEqual(advise([entry("ASA")], DEFAULT_ANSWERS, new Map()).top, []);
  });
});

describe("Auswahlhelfer: Vorbelegung der Vergleichstabelle", () => {
  it("liefert die Vorschlaege in Rangfolge, wie sie die Tabelle von links nach rechts belegen", () => {
    assert.deepEqual(adviceTypes(entries, { ...everything, purpose: "allround" }, new Map()), ["PLA", "PETG", "PLA-CF"]);
    assert.deepEqual(normalizeSelection(adviceTypes(entries, { ...everything, purpose: "allround" }, new Map()), entries, new Map()), ["PLA", "PETG", "PLA-CF"]);
  });

  it("bei nur zwei Vorschlaegen bleibt die dritte Spalte leer, ohne passende Art gibt es nichts", () => {
    assert.deepEqual(normalizeSelection(adviceTypes(entries, DEFAULT_ANSWERS, new Map()), entries, new Map()), ["PLA", "PETG", null]);
    assert.deepEqual(adviceTypes([entry("ASA")], DEFAULT_ANSWERS, new Map()), []);
  });
});

describe("Auswahlhelfer: gespeicherte Antworten", () => {
  it("uebernimmt gueltige Werte", () => {
    assert.deepEqual(parseAnswers({ purpose: "heat", enclosure: true, hardenedNozzle: false, dryer: true, smellOk: false }), {
      purpose: "heat", enclosure: true, hardenedNozzle: false, dryer: true, smellOk: false
    });
  });

  it("faellt bei Muell auf die Vorgabe zurueck", () => {
    for (const junk of [null, 5, "x", [], { purpose: "<script>", enclosure: "ja", dryer: 1 }]) {
      assert.deepEqual(parseAnswers(junk), DEFAULT_ANSWERS);
    }
  });
});

describe("Auswahlhelfer: Anzeige", () => {
  const render = (answers: AdvisorAnswers): string =>
    renderToStaticMarkup(<FilamentAdvisor entries={entries} counts={new Map([["petg", 2]])} answers={answers} onChange={() => undefined} onCompare={() => undefined} />);

  it("zeigt Titel, Frage, Ausstattung, drei Empfehlungen, Lagerbestand und den Vergleichsknopf", () => {
    const html = render({ ...DEFAULT_ANSWERS, purpose: "outdoor", enclosure: true, smellOk: true });
    assert.ok(html.includes("Welches Filament passt?"));
    assert.ok(html.includes("Gehärtete Düse"));
    assert.equal((html.match(/<li class="flex flex-col gap-2/g) ?? []).length, 3);
    assert.ok(html.includes("1. ASA"));
    assert.ok(html.includes("2. PETG"));
    assert.ok(html.includes("2 Spule(n) auf Lager"));
    assert.ok(html.includes("Nicht auf Lager"));
    assert.ok(html.includes("Diese vergleichen"));
  });

  it("zeigt bei zu wenig Passung nur die wirklich passenden Karten", () => {
    const html = render(DEFAULT_ANSWERS);
    assert.equal((html.match(/<li class="flex flex-col gap-2/g) ?? []).length, 2);
    assert.ok(html.includes("1. PLA"));
    assert.ok(html.includes("2. PETG"));
    assert.ok(!html.includes("3. "));
  });

  it("listet Arten, die nicht passen, mit Grund auf", () => {
    const html = render(DEFAULT_ANSWERS);
    assert.ok(html.includes("passen mit deiner Ausstattung nicht"));
    assert.ok(html.includes("braucht ein geschlossenes Gehäuse"));
  });

  it("Zwecke im Dropdown stehen alphabetisch", () => {
    const html = render(DEFAULT_ANSWERS);
    const labels = [...html.matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map((match) => match[1] ?? "");
    assert.equal(labels.length, 11);
    assert.deepEqual([...labels].sort((a, b) => a.localeCompare(b, "de", { sensitivity: "base" })), labels);
  });
});
