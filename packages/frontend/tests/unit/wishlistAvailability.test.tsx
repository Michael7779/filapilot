import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { BambuShopState, WishlistItem } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistAvailabilityBadge } from "../../src/components/WishlistAvailabilityBadge.js";
import { WishlistAvailabilityBar } from "../../src/components/WishlistAvailabilityBar.js";
import { WishlistItemRow } from "../../src/components/WishlistItemRow.js";
import { availabilityOfItem, deliverableWishes, shopInfoOfItem } from "../../src/lib/wishlistAvailability.js";

function wish(over: Partial<WishlistItem>): WishlistItem {
  return {
    id: "w1",
    kind: "FILAMENT",
    shopUrl: null,
    title: "Bambu Lab PLA Matte Anthrazit",
    note: null,
    quantity: 1,
    status: "OPEN",
    delivery: "REFILL",
    stockedAt: null,
    inOrder: false,
    unitPriceCents: null,
    manufacturerId: "m1",
    manufacturerName: "Bambu Lab",
    materialId: "p1",
    materialName: "PLA Matte",
    colorName: "Anthrazit",
    colorHex: "#000000",
    addedByUserId: null,
    addedByName: "micky",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedByName: null,
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...over
  };
}

const state: BambuShopState = {
  checkedAt: "2026-12-06T10:00:00.000Z",
  products: {
    "pla-matte": {
      checkedAt: "2026-12-06T10:00:00.000Z",
      variants: [
        { color: "Anthrazit", delivery: "REFILL", priceCents: 1699, available: true, id: "101", restockAt: null },
        { color: "Anthrazit", delivery: "SPOOL", priceCents: 1999, available: false, id: "102", restockAt: "2099-12-10T12:00:00.000Z" },
        { color: "Knochenweiß", delivery: "REFILL", priceCents: 1699, available: false, id: "103", restockAt: null }
      ]
    }
  }
};

describe("Wunschliste: Lieferbarkeit im Shop (Oberflaeche)", () => {
  it("nimmt nur lieferbare Wuensche mit festgelegter Lieferform in die Uebernahme und zaehlt die offenen getrennt", () => {
    const items = [
      wish({ id: "a" }),
      wish({ id: "b", delivery: "SPOOL" }),
      wish({ id: "c", colorName: "Knochenweiß" }),
      wish({ id: "d", inOrder: true }),
      wish({ id: "e", status: "DONE" }),
      wish({ id: "f", stockedAt: new Date("2026-12-05T10:00:00Z") }),
      wish({ id: "g", delivery: "ANY" }),
      wish({ id: "h", materialName: "PLA Basic" })
    ];
    assert.deepEqual(deliverableWishes(items, state), { ready: ["a"], undecided: 1 });
    assert.deepEqual(deliverableWishes(items, null), { ready: [], undecided: 0 });
    assert.equal(availabilityOfItem(wish({ delivery: "SPOOL" }), state), "SOLD_OUT");
  });

  it("zeigt die Marke je Zustand und bei unbekannt nichts", () => {
    assert.match(renderToStaticMarkup(<WishlistAvailabilityBadge availability="IN_STOCK" />), /Im Shop lieferbar/);
    assert.match(renderToStaticMarkup(<WishlistAvailabilityBadge availability="SOLD_OUT" />), /Im Shop ausverkauft/);
    assert.match(renderToStaticMarkup(<WishlistAvailabilityBadge availability="NOT_LISTED" />), /Im Shop nicht gefunden/);
    assert.equal(renderToStaticMarkup(<WishlistAvailabilityBadge availability="UNKNOWN" />), "");
  });

  it("zeigt Stand, Anzahl und sperrt die Uebernahme ohne lieferbare Wuensche", () => {
    const html = renderToStaticMarkup(<WishlistAvailabilityBar state={state} busy={false} readyCount={3} undecidedCount={2} onCheck={() => undefined} onTakeOver={() => undefined} />);
    assert.match(html, /Zuletzt geprüft/);
    assert.match(html, /Alle lieferbaren in die Bestellliste \(3\)/);
    assert.match(html, /2 lieferbare Wünsche stehen noch auf/);
    const idle = renderToStaticMarkup(<WishlistAvailabilityBar state={null} busy={false} readyCount={0} undecidedCount={0} onCheck={() => undefined} onTakeOver={() => undefined} />);
    assert.match(idle, /Noch nicht geprüft/);
    assert.match(idle, /disabled=""[^>]*>Alle lieferbaren/);
  });
});

describe("Wunschliste: Link in den Shop und Termin der Wiederverfuegbarkeit", () => {
  const rowWith = (item: WishlistItem): string =>
    renderToStaticMarkup(<WishlistItemRow item={item} canEdit={false} shopInfo={shopInfoOfItem(item, state)} onStatus={() => undefined} onEdit={() => undefined} onRemove={() => undefined} />);

  it("macht die Marke zum Link auf die Variante im Shop (neuer Tab, ohne Verbindung zu FilaPilot)", () => {
    const html = rowWith(wish({}));
    assert.ok(html.includes('<a href="https://eu.store.bambulab.com/de/products/pla-matte?id=101"'));
    assert.match(html, /target="_blank"[^>]*rel="noopener noreferrer"/);
    assert.ok(html.includes("Im Shop lieferbar"));
    assert.ok(html.includes("Im Bambu-Shop öffnen"));
  });

  it("zeigt bei ausverkauft den Termin, den der Shop nennt", () => {
    const html = rowWith(wish({ delivery: "SPOOL" }));
    assert.ok(html.includes("Im Shop ausverkauft"));
    assert.ok(html.includes("Laut Shop wieder lieferbar: ca. 10.12.2099"));
  });

  it("zeigt keinen Termin, wenn der Shop keinen nennt oder die Variante lieferbar ist", () => {
    assert.doesNotMatch(rowWith(wish({ colorName: "Knochenweiß" })), /Laut Shop wieder lieferbar/);
    assert.doesNotMatch(rowWith(wish({})), /Laut Shop wieder lieferbar/);
  });

  it("zeigt ohne Shop-Angaben weder Marke noch Link", () => {
    const html = renderToStaticMarkup(<WishlistItemRow item={wish({})} canEdit={false} onStatus={() => undefined} onEdit={() => undefined} onRemove={() => undefined} />);
    assert.ok(!html.includes("bambulab.com"));
  });

  it("verlinkt ohne bekannte Shop-Seite nichts", () => {
    assert.equal(shopInfoOfItem(wish({ manufacturerName: "Anderer Hersteller" }), state).url, null);
  });
});

describe("Wunschliste: Farbe, die es beim Hersteller nicht gibt", () => {
  const row = (item: WishlistItem): string =>
    renderToStaticMarkup(<WishlistItemRow item={item} canEdit={false} onStatus={() => undefined} onEdit={() => undefined} onRemove={() => undefined} />);

  it("warnt bei einer Farbe, die der Hersteller bei diesem Material nicht anbietet, und sonst nicht", () => {
    assert.match(row(wish({ materialName: "PLA Matte", colorName: "Schwarz" })), /Die Farbe „Schwarz“ gibt es bei PLA Matte nicht/);
    assert.doesNotMatch(row(wish({ materialName: "PLA Matte", colorName: "Anthrazit" })), /gibt es bei PLA Matte nicht/);
    assert.doesNotMatch(row(wish({ manufacturerName: "Anderer Hersteller", colorName: "Schwarz" })), /gibt es bei/);
    assert.doesNotMatch(row(wish({ colorName: null })), /gibt es bei/);
  });
});
