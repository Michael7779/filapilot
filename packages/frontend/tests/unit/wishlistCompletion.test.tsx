import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { WishlistItem } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistCompleteDialog } from "../../src/components/WishlistCompleteDialog.js";
import { WishlistOrderCompletion } from "../../src/components/WishlistOrderCompletion.js";
import { completionPlan } from "../../src/lib/wishlistCompletion.js";

const item = (id: string, over: Partial<WishlistItem> = {}): WishlistItem =>
  ({ id, kind: "FILAMENT", title: id, quantity: 1, inOrder: true, status: "ORDERED", stockedAt: null, ...over }) as WishlistItem;

const items = [
  item("offen", { status: "OPEN" }),
  item("bestellt"),
  item("zubehoer", { kind: "ACCESSORY" }),
  item("angelegt", { status: "DONE", stockedAt: new Date() }),
  item("nur-wunsch", { inOrder: false })
];
const noop = (): void => undefined;

describe("Bestellung erledigt: was wird geprueft und geloescht", () => {
  it("nimmt nur bestellte und erledigte Eintraege der Bestellliste; fehlende Spulen nur fuer bestelltes Filament", () => {
    assert.deepEqual(completionPlan(items), { deleteIds: ["bestellt", "zubehoer", "angelegt"], unstockedIds: ["bestellt"], openCount: 1 });
  });

  it("zeigt Admins beide Knoepfe, anderen nur das Anlegen", () => {
    const render = (isAdmin: boolean): string =>
      renderToStaticMarkup(<WishlistOrderCompletion items={items} isAdmin={isAdmin} onStocked={noop} onCompleted={noop} onSaveCsv={noop} />);
    assert.match(render(true), /Als Spulen im Bestand anlegen \(2\)/);
    assert.match(render(true), /Bestellung erledigt/);
    assert.match(render(false), /Als Spulen im Bestand anlegen/);
    assert.doesNotMatch(render(false), /Bestellung erledigt/);
  });

  it("Rueckfrage nennt Anzahl, fehlende Spulen und offene Eintraege", () => {
    const html = renderToStaticMarkup(<WishlistCompleteDialog plan={completionPlan(items)} busy={false} error={null} onDelete={noop} onKeep={noop} onSaveCsv={noop} />);
    assert.match(html, /3 bestellte Einträge löschen/);
    assert.match(html, /1 Filament-Eintrag ist noch nicht als Spule angelegt/);
    assert.match(html, /1 offener Eintrag bleibt stehen/);
    assert.match(html, /nicht rückgängig/);
    assert.match(html, /Behalten/);
  });

  it("ohne etwas Bestelltes laesst sich nichts loeschen", () => {
    const html = renderToStaticMarkup(<WishlistCompleteDialog plan={completionPlan([item("offen", { status: "OPEN" })])} busy={false} error={null} onDelete={noop} onKeep={noop} onSaveCsv={noop} />);
    assert.match(html, /Markiere sie in der Bestellliste als bestellt/);
    assert.doesNotMatch(html, />Löschen</);
  });
});
