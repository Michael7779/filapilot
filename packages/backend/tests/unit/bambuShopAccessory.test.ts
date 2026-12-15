import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { accessoryShopInfo, bambuShopHandleFromUrl, bambuShopVariantIdFromUrl, wishlistAvailability, wishlistShopInfo, type BambuShopState } from "@filapilot/shared";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const SINGLE = "https://eu.store.bambulab.com/de/products/activated-carbon-air-filter-x1-p1-series";
const TUBE = "https://eu.store.bambulab.com/de/products/silicone-tube?skr=yes&id=48909185122652&modelId=529681";

const state: BambuShopState = {
  checkedAt: "2026-12-15T11:00:00.000Z",
  products: {
    "activated-carbon-air-filter-x1-p1-series": {
      checkedAt: "2026-12-15T11:00:00.000Z",
      variants: [{ color: null, delivery: null, priceCents: 699, available: true, id: "43719638221019", restockAt: null }]
    },
    "silicone-tube": {
      checkedAt: "2026-12-15T11:00:00.000Z",
      variants: [
        { color: null, delivery: null, priceCents: 413, available: true, id: "48909185089884", restockAt: null },
        { color: null, delivery: null, priceCents: 621, available: false, id: "48909185122652", restockAt: "2026-12-20T12:00:00.000Z" },
        { color: null, delivery: null, priceCents: 362, available: true, id: "49423847719260", restockAt: null }
      ]
    }
  }
};

describe("Bambu-Shop: Handle und Variante aus einem Zubehoer-Link", () => {
  it("liest den Produktnamen aus Links des EU-Shops, mit und ohne Sprache", () => {
    assert.equal(bambuShopHandleFromUrl(SINGLE), "activated-carbon-air-filter-x1-p1-series");
    assert.equal(bambuShopHandleFromUrl(TUBE), "silicone-tube");
    assert.equal(bambuShopHandleFromUrl("https://eu.store.bambulab.com/products/Silicone-Tube/#x"), "silicone-tube");
    assert.equal(bambuShopHandleFromUrl("https://EU.store.bambulab.com/en-gb/products/hotend"), "hotend");
  });

  it("lehnt fremde Rechner, Tricks mit der Adresse und alles andere als eine Produktseite ab", () => {
    // Absichtlich auch die unverschluesselte Adresse: sie muss abgewiesen werden.
    /* eslint-disable sonarjs/no-clear-text-protocols */
    for (const url of [
      "",
      "https://example.com/de/products/silicone-tube",
      "http://eu.store.bambulab.com/de/products/silicone-tube",
      "https://eu.store.bambulab.com.example.com/de/products/silicone-tube",
      "https://eu.store.bambulab.com@example.com/de/products/silicone-tube",
      "https://eu.store.bambulab.com/de/collections/accessories",
      "https://eu.store.bambulab.com/de/products/",
      "https://eu.store.bambulab.com/de/products/../admin",
      "https://eu.store.bambulab.com/de/products/a_b",
      "https://eu.store.bambulab.com/de/de/de/products/x"
    ]) {
      assert.equal(bambuShopHandleFromUrl(url), null, url);
    }
    /* eslint-enable sonarjs/no-clear-text-protocols */
  });

  it("liest die Variantennummer nur als Ziffern", () => {
    assert.equal(bambuShopVariantIdFromUrl(TUBE), "48909185122652");
    assert.equal(bambuShopVariantIdFromUrl(SINGLE), null);
    assert.equal(bambuShopVariantIdFromUrl("https://eu.store.bambulab.com/products/x?id=12ab"), null);
    assert.equal(bambuShopVariantIdFromUrl("https://eu.store.bambulab.com/products/x?modelid=5"), null);
  });
});

describe("Bambu-Shop: Stand eines Zubehoer-Wunsches", () => {
  it("nimmt bei einer einzigen Variante diese: lieferbar mit Preis", () => {
    assert.deepEqual(accessoryShopInfo(SINGLE, state, NOW), { availability: "IN_STOCK", url: null, restockAt: null, priceCents: 699, needsVariant: false });
  });

  it("nimmt bei mehreren Varianten die aus dem Link und nennt bei ausverkauft den Termin", () => {
    const info = accessoryShopInfo(TUBE, state, NOW);
    assert.equal(info.availability, "SOLD_OUT");
    assert.equal(info.priceCents, 621);
    assert.equal(info.restockAt, "2026-12-20T12:00:00.000Z");
  });

  it("verlangt bei mehreren Varianten ohne Nummer im Link die Wahl einer Variante, statt zu raten", () => {
    const info = accessoryShopInfo("https://eu.store.bambulab.com/de/products/silicone-tube", state, NOW);
    assert.deepEqual(info, { availability: "UNKNOWN", url: null, restockAt: null, priceCents: null, needsVariant: true });
  });

  it("meldet eine Variante, die es auf der Seite nicht gibt, als nicht gefunden", () => {
    assert.equal(accessoryShopInfo("https://eu.store.bambulab.com/de/products/silicone-tube?id=1", state, NOW).availability, "NOT_LISTED");
  });

  it("weiss nichts ueber noch nicht geprueftes, fremdes oder fehlendes", () => {
    for (const link of [null, "", "https://example.com/de/products/silicone-tube", "https://eu.store.bambulab.com/de/products/unbekannt"]) {
      assert.deepEqual(accessoryShopInfo(link, state, NOW), { availability: "UNKNOWN", url: null, restockAt: null, priceCents: null, needsVariant: false }, String(link));
    }
    assert.equal(accessoryShopInfo(SINGLE, null, NOW).availability, "UNKNOWN");
    // Namen wie "constructor" duerfen nie auf Eigenschaften des Objekts treffen
    assert.equal(accessoryShopInfo("https://eu.store.bambulab.com/de/products/constructor", state, NOW).availability, "UNKNOWN");
  });

  it("gilt in den allgemeinen Funktionen nur fuer Zubehoer; Filament behaelt sein Verhalten", () => {
    const subject = { manufacturerName: "Bambu Lab", materialName: null, colorName: null, delivery: "ANY" as const };
    assert.equal(wishlistAvailability({ ...subject, kind: "ACCESSORY", shopUrl: SINGLE }, state), "IN_STOCK");
    assert.equal(wishlistShopInfo({ ...subject, kind: "ACCESSORY", shopUrl: TUBE }, state, NOW).priceCents, 621);
    assert.equal(wishlistAvailability({ ...subject, shopUrl: SINGLE }, state), "UNKNOWN");
    assert.deepEqual(wishlistShopInfo(subject, state, NOW), { availability: "UNKNOWN", url: null, restockAt: null, priceCents: null, needsVariant: false });
  });
});
