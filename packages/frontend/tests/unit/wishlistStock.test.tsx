import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { WishlistStockEntry, WishlistStockPreview } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistStockList } from "../../src/components/WishlistStockList.js";
import { defaultStockChoices, selectedStockEntries, stockSummary, suggestedPurchaseDate } from "../../src/lib/wishlistStock.js";

function entry(over: Partial<WishlistStockEntry>): WishlistStockEntry {
  return {
    itemId: "w1",
    title: "Bambu Lab PLA Matte Zitronengelb",
    quantity: 2,
    delivery: "REFILL",
    unitPriceCents: 1150,
    manufacturerName: "Bambu Lab",
    materialName: "PLA Matte",
    colorName: "Zitronengelb",
    colorHex: "#F7D959",
    addedByName: "micky",
    orderedAt: null,
    blockReason: null,
    suggestedInventoryId: null,
    fromGuest: false,
    ...over
  };
}

const preview = (entries: WishlistStockEntry[]): WishlistStockPreview => ({
  entries,
  inventories: [
    { id: "i-zeta", name: "Zeta" },
    { id: "i-alpha", name: "Alpha" }
  ]
});

describe("Spulen im Bestand anlegen: Vorbelegung und Auswahl", () => {
  it("belegt das vorgeschlagene Lager vor, sonst das erste erlaubte, und laesst gesperrte Wuensche leer", () => {
    const choices = defaultStockChoices(
      preview([entry({ itemId: "a", suggestedInventoryId: "i-alpha" }), entry({ itemId: "b" }), entry({ itemId: "c", blockReason: "NO_DELIVERY" }), entry({ itemId: "d", suggestedInventoryId: "fremd" })])
    );
    assert.deepEqual(choices, { a: "i-alpha", b: "i-zeta", d: "i-zeta" });
  });

  it("schickt nur anlegbare Wuensche mit gewaehltem Lager und zaehlt Wuensche und Spulen", () => {
    const entries = [entry({ itemId: "a", quantity: 3 }), entry({ itemId: "b", quantity: 2 }), entry({ itemId: "c", blockReason: "NO_CATALOG" })];
    const choices = { a: "i-alpha", b: "", c: "i-alpha" };
    assert.deepEqual(selectedStockEntries(entries, choices), [{ itemId: "a", inventoryId: "i-alpha" }]);
    assert.deepEqual(stockSummary(entries, choices), { items: 1, spools: 3 });
    assert.deepEqual(stockSummary([], {}), { items: 0, spools: 0 });
  });
});

describe("Spulen im Bestand anlegen: Kaufdatum", () => {
  it("schlaegt das Bestelldatum vor, wenn alle anlegbaren Wuensche dasselbe haben, sonst nichts", () => {
    const same = [entry({ itemId: "a", orderedAt: "2026-12-05" }), entry({ itemId: "b", orderedAt: "2026-12-05" }), entry({ itemId: "c", orderedAt: null, blockReason: "NO_DELIVERY" })];
    assert.equal(suggestedPurchaseDate(same), "2026-12-05");
    assert.equal(suggestedPurchaseDate([entry({ itemId: "a", orderedAt: "2026-12-05" }), entry({ itemId: "b", orderedAt: "2026-12-06" })]), null);
    assert.equal(suggestedPurchaseDate([entry({ itemId: "a", orderedAt: "2026-12-05" }), entry({ itemId: "b", orderedAt: null })]), null);
    assert.equal(suggestedPurchaseDate([]), null);
  });
});

describe("Spulen im Bestand anlegen: Liste", () => {
  it("zeigt Menge, Hersteller, Material, Farbe, Lieferform und Preis und sortiert die Lager alphabetisch", () => {
    const data = preview([entry({ itemId: "a" })]);
    const html = renderToStaticMarkup(<WishlistStockList preview={data} choices={{ a: "i-alpha" }} onChoose={() => undefined} />);
    assert.match(html, /2x/);
    assert.match(html, /Bambu Lab · PLA Matte · Zitronengelb/);
    assert.match(html, /Nachfüllung/);
    assert.match(html, /11,50/);
    assert.ok(html.indexOf("Alpha") < html.indexOf("Zeta"));
    assert.match(html, /<option value="i-alpha" selected="">Alpha<\/option>/);
  });

  it("zeigt bei einem gesperrten Wunsch den Grund und keine Lager-Auswahl", () => {
    const data = preview([entry({ itemId: "a", blockReason: "NO_DELIVERY", delivery: "ANY", unitPriceCents: null })]);
    const html = renderToStaticMarkup(<WishlistStockList preview={data} choices={{}} onChoose={() => undefined} />);
    assert.match(html, /Spule oder Nachfüllung ist noch offen/);
    assert.match(html, /ohne Preis/);
    assert.doesNotMatch(html, /<select/);
  });
});
