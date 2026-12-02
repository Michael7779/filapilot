import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { BambuConnectionInfo, BambuSyncQuestion } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { BambuSyncQuestionsModal } from "../../src/components/BambuSyncQuestionsModal.js";
import { BambuSyncStatus } from "../../src/components/BambuSyncStatus.js";

function question(candidates: BambuSyncQuestion["candidates"]): BambuSyncQuestion {
  return { cloudId: "c1", label: "Bambu Lab PLA Basic Schwarz", colorHex: "#000000", remainingG: 800, totalG: 1000, candidates };
}

const candidate = (spoolId: string, closeColor: boolean) => ({ spoolId, label: "Schwarz " + spoolId, colorHex: "#000000", closeColor });

const render = (questions: BambuSyncQuestion[]): string =>
  renderToStaticMarkup(<BambuSyncQuestionsModal inventoryId="i1" questions={questions} onDone={() => undefined} onLater={() => undefined} />);

describe("Rueckfrage: ist die neue Cloud-Spule schon im Bestand?", () => {
  it("nennt die neue Spule, was die Cloud meldet, und bietet die ungeoeffnete Spule und 'neu anlegen' an", () => {
    const html = render([question([candidate("a", true)])]);
    assert.match(html, /Ist das schon im Bestand\? \(1\)/);
    assert.match(html, /Bambu Lab PLA Basic Schwarz/);
    assert.match(html, /800 g von 1000 g/);
    assert.match(html, /Meine ungeöffnete Spule „Schwarz a“/);
    assert.match(html, /gleiche Farbe/);
    assert.match(html, /Nein, als neue Spule anlegen/);
    assert.match(html, /Später entscheiden/);
    assert.match(html, /Übernehmen/);
  });

  it("waehlt bei genau einer Spule mit gleicher Farbe diese vor, sonst 'neu anlegen' (nie raten)", () => {
    const one = render([question([candidate("a", true), candidate("b", false)])]);
    assert.match(one, /<input[^>]*type="radio"[^>]*checked=""[^>]*\/>(?:(?!<input)[\s\S])*?Schwarz a/);
    const two = render([question([candidate("a", true), candidate("b", true)])]);
    assert.match(two, /checked=""[^>]*\/>(?:(?!<input)[\s\S])*?Nein, als neue Spule anlegen/);
    const none = render([question([candidate("a", false)])]);
    assert.match(none, /checked=""[^>]*\/>(?:(?!<input)[\s\S])*?Nein, als neue Spule anlegen/);
  });

  it("ist ein Dialog mit Titel (fuer Screenreader) und fragt jede Spule einzeln", () => {
    const html = render([question([candidate("a", true)]), { ...question([candidate("b", false)]), cloudId: "c2", label: "Bambu Lab PLA Basic Weiß" }]);
    assert.match(html, /role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="sync-questions-title"/);
    assert.equal(html.match(/<fieldset/g)?.length, 2);
    assert.match(html, /Ist das schon im Bestand\? \(2\)/);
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
    pendingSpools
  });

  it("zeigt den Hinweis nur bei wartenden Spulen und den Knopf nur, wenn man zuordnen darf", () => {
    assert.doesNotMatch(renderToStaticMarkup(<BambuSyncStatus info={info(0)} onAssignPending={() => undefined} canAssign />), /warten auf deine Entscheidung/);
    const withButton = renderToStaticMarkup(<BambuSyncStatus info={info(2)} onAssignPending={() => undefined} canAssign />);
    assert.match(withButton, /2 neue Spule\(n\) aus der Bambu-Cloud warten auf deine Entscheidung/);
    assert.match(withButton, /Jetzt zuordnen/);
    const readOnly = renderToStaticMarkup(<BambuSyncStatus info={info(2)} onAssignPending={() => undefined} />);
    assert.match(readOnly, /warten auf deine Entscheidung/);
    assert.doesNotMatch(readOnly, /Jetzt zuordnen/);
  });
});
