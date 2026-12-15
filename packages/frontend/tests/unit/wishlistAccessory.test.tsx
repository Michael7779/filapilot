import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { groupWishlistByManufacturer, type BambuShopState, type WishlistItem } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistForm } from "../../src/components/WishlistForm.js";
import { WishlistItemRow } from "../../src/components/WishlistItemRow.js";
import { WishlistOrderLineRow } from "../../src/components/WishlistOrderLineRow.js";
import { accessoryShopPrice, deliverableWishes, shopInfoOfItem } from "../../src/lib/wishlistAvailability.js";

const SHOP_URL = "https://eu.store.bambulab.com/de/products/activated-carbon-air-filter-x1-p1-series";

const accessory: WishlistItem = {
  id: "w1",
  kind: "ACCESSORY",
  shopUrl: SHOP_URL,
  title: "Aktivkohlefilter",
  note: null,
  quantity: 2,
  status: "OPEN",
  delivery: "ANY",
  stockedAt: null,
  inOrder: true,
  unitPriceCents: null,
  manufacturerId: null,
  manufacturerName: null,
  materialId: null,
  materialName: null,
  colorName: null,
  colorHex: null,
  addedByUserId: null,
  addedByName: "micky",
  createdAt: new Date("2026-12-13T10:00:00Z"),
  updatedByName: null,
  updatedAt: new Date("2026-12-13T10:00:00Z")
};

const nothing = (): void => undefined;
const renderForm = (editing: WishlistItem | null): string =>
  renderToStaticMarkup(<WishlistForm editing={editing} onSaved={async () => undefined} onClose={nothing} />);

describe("Wunschliste: Zubehoer im Dialog", () => {
  it("bietet beim Hinzufuegen beide Arten an, Filament ist gewaehlt", () => {
    const html = renderForm(null);
    assert.ok(html.includes("Zubehör &amp; Ersatzteile"));
    assert.match(html, /type="radio"[^>]*checked=""[^>]*value="FILAMENT"/);
    assert.ok(html.includes("Material"));
    assert.ok(!html.includes("Shop-Link"));
  });
});

describe("Wunschliste: Zubehoer in den Listen", () => {
  it("zeigt Marke und Link, aber keine Warnung zu Spule oder Nachfuellung", () => {
    const html = renderToStaticMarkup(<WishlistItemRow item={accessory} canEdit onStatus={nothing} onEdit={nothing} onRemove={nothing} />);
    assert.ok(html.includes("Zubehör"));
    assert.ok(html.includes(`href="${SHOP_URL}"`));
    assert.match(html, /rel="noopener noreferrer"/);
    assert.ok(!html.includes("Spule oder Nachfüllung noch offen"));
  });

  it("zeigt in der Bestellliste keine Lieferform-Auswahl und einen Preis je Stueck", () => {
    const line = groupWishlistByManufacturer([accessory], "de")[0]?.lines[0];
    assert.ok(line);
    const html = renderToStaticMarkup(
      <WishlistOrderLineRow line={line} canEdit={() => true} suggestionCents={null} onBulk={nothing} onEdit={nothing} onRemove={nothing} />
    );
    assert.ok(!html.includes("Lieferform"));
    assert.ok(html.includes("Preis je Stück"));
    assert.ok(html.includes(`href="${SHOP_URL}"`));
  });

  // Absichtlich gefaehrliche Eingaben: der Test belegt, dass sie nie verlinkt werden.
  /* eslint-disable sonarjs/code-eval */
  it("verlinkt nie etwas anderes als https", () => {
    const html = renderToStaticMarkup(
      <WishlistItemRow item={{ ...accessory, shopUrl: "javascript:alert(1)" }} canEdit={false} onStatus={nothing} onEdit={nothing} onRemove={nothing} />
    );
    assert.ok(!html.includes("javascript:"));
  });
  /* eslint-enable sonarjs/code-eval */
});

const TUBE_URL = "https://eu.store.bambulab.com/de/products/silicone-tube?id=2";
const shop: BambuShopState = {
  checkedAt: "2026-12-15T11:00:00.000Z",
  products: {
    "activated-carbon-air-filter-x1-p1-series": {
      checkedAt: "2026-12-15T11:00:00.000Z",
      variants: [{ color: null, delivery: null, priceCents: 699, available: true, id: "1", restockAt: null }]
    },
    "silicone-tube": {
      checkedAt: "2026-12-15T11:00:00.000Z",
      variants: [
        { color: null, delivery: null, priceCents: 413, available: true, id: "1", restockAt: null },
        { color: null, delivery: null, priceCents: 621, available: true, id: "2", restockAt: null }
      ]
    }
  }
};

describe("Wunschliste: Lieferbarkeit und Preis bei Zubehoer", () => {
  const row = (item: WishlistItem): string =>
    renderToStaticMarkup(<WishlistItemRow item={item} canEdit={false} shopInfo={shopInfoOfItem(item, shop)} onStatus={nothing} onEdit={nothing} onRemove={nothing} />);

  it("zeigt Marke und Shop-Preis der Variante aus dem Link", () => {
    const html = row({ ...accessory, shopUrl: TUBE_URL });
    assert.ok(html.includes("Im Shop lieferbar"));
    assert.ok(html.includes("Shop-Preis 6,21"));
  });

  it("verlangt bei mehreren Varianten ohne Nummer im Link einen Link mit Variante", () => {
    const html = row({ ...accessory, shopUrl: "https://eu.store.bambulab.com/de/products/silicone-tube" });
    assert.ok(html.includes("Mehrere Varianten"));
    assert.ok(!html.includes("Shop-Preis"));
  });

  it("zeigt ohne Pruefung oder ohne Shop-Link weder Marke noch Preis", () => {
    const html = renderToStaticMarkup(<WishlistItemRow item={{ ...accessory, shopUrl: null }} canEdit={false} shopInfo={shopInfoOfItem({ ...accessory, shopUrl: null }, shop)} onStatus={nothing} onEdit={nothing} onRemove={nothing} />);
    assert.ok(!html.includes("Im Shop"));
    assert.ok(!html.includes("Shop-Preis"));
  });

  it("nimmt lieferbares Zubehoer ohne Rueckfrage in die Uebernahme", () => {
    const items = [{ ...accessory, id: "z", inOrder: false, delivery: "ANY" as const, shopUrl: TUBE_URL }];
    assert.deepEqual(deliverableWishes(items, shop), { ready: ["z"], undecided: 0 });
  });

  it("schlaegt in der Bestellliste den Shop-Preis als Preis je Stueck vor", () => {
    const items = [
      { ...accessory, id: "a", shopUrl: null },
      { ...accessory, id: "b", shopUrl: TUBE_URL }
    ];
    assert.equal(accessoryShopPrice(items, shop), 621);
    assert.equal(accessoryShopPrice([items[0] as WishlistItem], shop), null);
  });
});
