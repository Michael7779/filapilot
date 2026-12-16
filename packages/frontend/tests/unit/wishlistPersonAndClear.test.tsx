import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import "../../src/i18n/index.js";
import { WishlistPersonSelect } from "../../src/components/WishlistPersonSelect.js";
import { WishlistClearActions } from "../../src/components/WishlistClearActions.js";
import { personToSend } from "../../src/lib/wishlistPerson.js";

const people = [
  { id: "1", username: "zoe" },
  { id: "2", username: "Anna" },
  { id: "3", username: "micky" }
];
const optionLabels = (html: string): string[] => [...html.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((match) => match[1] ?? "");

describe("Wunsch fuer eine andere Person: Auswahl", () => {
  it("bietet alle Konten alphabetisch an und waehlt die eingetragene Person", () => {
    const html = renderToStaticMarkup(<WishlistPersonSelect people={people} value="3" formerName={null} onChange={() => undefined} />);
    assert.ok(html.includes("Hinzugefügt von"));
    assert.deepEqual(optionLabels(html), ["Anna", "micky", "zoe"]);
    assert.match(html, /<option value="3" selected="">micky<\/option>/);
  });

  it("zeigt den Namen eines geloeschten Kontos, solange niemand anderes gewaehlt ist", () => {
    const html = renderToStaticMarkup(<WishlistPersonSelect people={people} value="" formerName="ehemals" onChange={() => undefined} />);
    assert.equal(optionLabels(html)[0], "ehemals");
  });

  it("ohne geladene Konten erscheint kein Feld", () => {
    assert.equal(renderToStaticMarkup(<WishlistPersonSelect people={[]} value="3" formerName={null} onChange={() => undefined} />), "");
  });

  it("geschickt wird die Person nur, wenn sie sich aendert", () => {
    assert.equal(personToSend("3", "3"), undefined);
    assert.equal(personToSend("2", "3"), "2");
    assert.equal(personToSend("", "3"), undefined);
    assert.equal(personToSend("2", null), "2");
  });
});

describe("Wunschliste leeren: Knoepfe", () => {
  const render = (props: { isAdmin: boolean; total: number; done: number }): string =>
    renderToStaticMarkup(<WishlistClearActions {...props} onClearDone={() => undefined} onClearAll={() => undefined} />);

  it("Admins sehen 'Wunschliste leeren', andere nicht", () => {
    assert.ok(render({ isAdmin: true, total: 3, done: 0 }).includes("Wunschliste leeren"));
    assert.ok(!render({ isAdmin: false, total: 3, done: 1 }).includes("Wunschliste leeren"));
  });

  it("'erledigte entfernen' bleibt fuer alle, sobald es erledigte gibt", () => {
    assert.ok(render({ isAdmin: false, total: 3, done: 2 }).includes("2 erledigte entfernen"));
    assert.ok(!render({ isAdmin: false, total: 3, done: 0 }).includes("erledigte entfernen"));
  });

  it("eine leere Liste hat keine Knoepfe", () => {
    assert.equal(render({ isAdmin: true, total: 0, done: 0 }), "");
  });
});
