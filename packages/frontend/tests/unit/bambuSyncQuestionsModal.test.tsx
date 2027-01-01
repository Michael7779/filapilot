import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { BambuConnectionInfo, BambuSyncQuestion } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { BambuSyncQuestionsModal } from "../../src/components/BambuSyncQuestionsModal.js";
import { BambuSyncStatus } from "../../src/components/BambuSyncStatus.js";

function question(candidates: BambuSyncQuestion["candidates"], others: BambuSyncQuestion["others"] = []): BambuSyncQuestion {
  return { cloudId: "c1", label: "Bambu Lab PLA Basic Schwarz", colorHex: "#000000", remainingG: 800, totalG: 1000, candidates, others };
}

const candidate = (spoolId: string, closeColor: boolean, label = "Schwarz " + spoolId, archived = false) => ({
  spoolId,
  label,
  colorHex: "#000000",
  closeColor,
  archived,
  exact: closeColor && !archived,
  openedRemainingG: null,
  purchasedAt: null,
  purchasePriceCents: null,
  location: null
});

// true, wenn das Auswahlfeld vor diesem Text angehakt ist (jedes Teilstueck reicht von einem Feld bis zum naechsten)
const isChecked = (html: string, text: string): boolean => html.split("<input").some((part) => part.includes('checked=""') && part.includes(text));

const render = (questions: BambuSyncQuestion[]): string =>
  renderToStaticMarkup(<BambuSyncQuestionsModal inventoryId="i1" questions={questions} onDone={() => undefined} onLater={() => undefined} />);

describe("Rueckfrage: ist die neue Cloud-Spule schon im Bestand?", () => {
  it("nennt die neue Spule, was die Cloud meldet, und bietet die ungeoeffnete Spule und 'neu anlegen' an", () => {
    const html = render([question([candidate("a", true)])]);
    assert.match(html, /Welche Spule ist das\? \(1\)/);
    assert.match(html, /Bambu Lab PLA Basic Schwarz/);
    assert.match(html, /800 g von 1000 g/);
    assert.match(html, /Meine ungeöffnete Spule „Schwarz a“/);
    assert.match(html, /gleiche Farbe/);
    assert.match(html, /Nein, als neue Spule anlegen/);
    assert.match(html, /Später entscheiden/);
    assert.match(html, /Übernehmen/);
  });

  it("waehlt bei genau einer passenden Spule diese vor; 'neu anlegen' nie, solange es etwas zu waehlen gibt", () => {
    const one = render([question([candidate("a", true), candidate("b", false)])]);
    assert.ok(isChecked(one, "Schwarz a"));
    for (const open of [question([candidate("a", false)]), question([], [{ spoolId: "o", label: "Bambu Lab PLA Basic Rot" }])]) {
      const html = render([open]);
      assert.ok(!isChecked(html, "Nein, als neue Spule anlegen"));
      assert.match(html, /<button[^>]*disabled=""[^>]*>Übernehmen/);
    }
    assert.ok(isChecked(render([question([])]), "Nein, als neue Spule anlegen"));
  });

  it("bietet weitere unbenutzte Spulen alphabetisch zur Wahl an", () => {
    const html = render([question([], [{ spoolId: "z", label: "Zett" }, { spoolId: "a", label: "Anton" }])]);
    assert.match(html, /Eine andere Spule aus dem Bestand/);
    assert.ok(html.indexOf("Anton") < html.indexOf("Zett"));
  });

  it("sagt bei einer schon als geoeffnet gefuehrten Spule, wie viel noch drauf ist", () => {
    const html = render([question([{ ...candidate("a", true), openedRemainingG: 640 }])]);
    assert.match(html, /Meine Spule „Schwarz a“ \(gilt schon als geöffnet, 640 g\)/);
  });

  it("waehlt bei mehreren gleichen Rollen die erste vor und gibt jeder Frage eine andere Rolle", () => {
    const rolls = [candidate("a", true, "Schwarz"), candidate("b", true, "Schwarz")];
    const html = render([question(rolls), { ...question(rolls), cloudId: "c2" }]);
    const checked = html.match(/<input[^>]*checked=""[^>]*>/g) ?? [];
    assert.equal(checked.length, 2);
    assert.ok(!checked.some((input) => input.includes('disabled=""')));
    // die Rolle der jeweils anderen Frage ist gesperrt
    assert.equal(html.match(/<input[^>]*disabled=""[^>]*>/g)?.length, 2);
    assert.ok(!isChecked(html, "Nein, als neue Spule anlegen"));
  });

  it("raet bei verschieden benannten passenden Farben nichts: nichts vorgewaehlt, 'Uebernehmen' gesperrt", () => {
    const html = render([question([candidate("a", true), candidate("b", true)])]);
    assert.doesNotMatch(html, /checked=""/);
    assert.match(html, /Bitte bei jeder Spule eine Antwort wählen/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Übernehmen/);
  });

  it("bietet eine in der Cloud geloeschte, archivierte Spule als \"wiederherstellen\" an und waehlt sie nie von selbst vor", () => {
    const html = render([question([candidate("old", true, "Schwarz", true)])]);
    assert.match(html, /Meine gelöschte Spule „Schwarz“ wiederherstellen/);
    assert.doesNotMatch(html, /Meine ungeöffnete Spule/);
    assert.doesNotMatch(html, /checked=""/);
    assert.match(html, /Bitte bei jeder Spule eine Antwort wählen/);
  });

  it("zeigt ungeoeffnete und archivierte Spule nebeneinander, ohne eine von beiden vorzuwaehlen", () => {
    const html = render([question([candidate("a", true, "Schwarz"), candidate("old", true, "Schwarz", true)])]);
    assert.match(html, /Meine ungeöffnete Spule „Schwarz“/);
    assert.match(html, /Meine gelöschte Spule „Schwarz“ wiederherstellen/);
    assert.doesNotMatch(html, /checked=""/);
  });

  it("zeigt Kaufdatum, Preis und Lagerort, damit man gleiche Rollen unterscheiden kann", () => {
    const html = render([question([{ ...candidate("a", true), purchasedAt: "2026-11-01T00:00:00.000Z", purchasePriceCents: 1999, location: "Regal A" }])]);
    assert.match(html, /gekauft 01\.11\.2026 · 19,99\s€ · Regal A/);
  });

  it("ist ein Dialog mit Titel (fuer Screenreader) und fragt jede Spule einzeln", () => {
    const html = render([question([candidate("a", true)]), { ...question([candidate("b", false)]), cloudId: "c2", label: "Bambu Lab PLA Basic Weiß" }]);
    assert.match(html, /role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="sync-questions-title"/);
    assert.equal(html.match(/<fieldset/g)?.length, 2);
    assert.match(html, /Welche Spule ist das\? \(2\)/);
  });
});

describe("Hinweis auf wartende Cloud-Spulen auf der Spulen-Seite", () => {
  const info = (pendingSpools: number): BambuConnectionInfo => ({
    connected: true,
    region: "global",
    connectedByName: "Micky",
    connectedAt: "2026-12-01T10:00:00.000Z",
    tokenExpiresAt: null,
    lastSyncAt: null,
    lastSyncSummary: null,
    lastAttemptAt: null,
    lastSyncAuto: true,
    lastSyncError: null,
    autoSyncMinutes: 60,
    pendingSpools,
    expired: false
  });

  it("zeigt den Hinweis nur bei wartenden Spulen und den Knopf nur, wenn man zuordnen darf", () => {
    assert.doesNotMatch(renderToStaticMarkup(<BambuSyncStatus info={info(0)} onAssignPending={() => undefined} canAssign />), /warten darauf, dass du/);
    const withButton = renderToStaticMarkup(<BambuSyncStatus info={info(2)} onAssignPending={() => undefined} canAssign />);
    assert.match(withButton, /2 neue Spule\(n\) aus der Bambu-Cloud warten darauf/);
    assert.match(withButton, /Jetzt zuordnen/);
    const readOnly = renderToStaticMarkup(<BambuSyncStatus info={info(2)} onAssignPending={() => undefined} />);
    assert.match(readOnly, /warten darauf, dass du/);
    assert.doesNotMatch(readOnly, /Jetzt zuordnen/);
  });

  it("sagt bei abgelehnter Anmeldung, dass man sich neu anmelden muss - mit Link nur fuer den, der es darf", () => {
    const expired = { ...info(0), connected: false, expired: true };
    const owner = renderToStaticMarkup(<BambuSyncStatus info={expired} onManage={() => undefined} />);
    assert.match(owner, /Anmeldung bei der Bambu-Cloud ist abgelaufen/);
    assert.match(owner, /<button[^>]*>Neu anmelden<\/button>/);
    const other = renderToStaticMarkup(<BambuSyncStatus info={expired} />);
    assert.match(other, /Der Besitzer des Lagers muss sich neu anmelden/);
    assert.doesNotMatch(other, /<button/);
    assert.equal(renderToStaticMarkup(<BambuSyncStatus info={{ ...expired, expired: false }} />), "");
  });

  it("fuehrt ueber 'Verbindung verwalten' zum Bambu-Dialog - nur fuer Konten, die ihn oeffnen duerfen", () => {
    assert.match(renderToStaticMarkup(<BambuSyncStatus info={info(0)} onManage={() => undefined} />), /<button[^>]*>Verbindung verwalten<\/button>/);
    assert.doesNotMatch(renderToStaticMarkup(<BambuSyncStatus info={info(0)} />), /Verbindung verwalten/);
  });
});
