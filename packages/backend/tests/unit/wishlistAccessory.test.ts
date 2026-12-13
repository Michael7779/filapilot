import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupWishlistByManufacturer, titleFromShopUrl, undecidedDeliveryIds, type WishlistItem } from "@filapilot/shared";

describe("Wunschliste: Titelvorschlag aus dem Shop-Link", () => {
  it("macht aus dem letzten Teil des Links einen lesbaren Titel", () => {
    assert.equal(
      titleFromShopUrl("https://eu.store.bambulab.com/de/products/activated-carbon-air-filter-x1-p1-series"),
      "Activated Carbon Air Filter X1 P1 Series"
    );
    assert.equal(titleFromShopUrl(" https://eu.store.bambulab.com/de/products/hotend-x1?id=123#top "), "Hotend X1");
  });

  it("liefert nichts fuer Links ohne Produktname oder ohne https", () => {
    // Absichtlich gefaehrliche Eingaben: der Test belegt, dass sie abgewiesen werden.
    // eslint-disable-next-line sonarjs/code-eval
    for (const url of ["", "abc", "http://example.com/products/filter", "javascript:alert(1)", "https://example.com/", "https://example.com/products/%E0%A4%A"]) {
      assert.equal(titleFromShopUrl(url), "", url);
    }
  });

  it("kuerzt auf die Titellaenge eines Wunsches", () => {
    assert.ok(titleFromShopUrl(`https://example.com/products/${"ab-".repeat(100)}`).length <= 120);
  });
});

describe("Wunschliste: Zubehoer in der Bestellliste", () => {
  const wish = (id: string, kind: WishlistItem["kind"], title: string): WishlistItem => ({
    id,
    kind,
    shopUrl: null,
    title,
    note: null,
    quantity: 1,
    status: "OPEN",
    delivery: "ANY",
    stockedAt: null,
    inOrder: false,
    unitPriceCents: null,
    manufacturerId: null,
    manufacturerName: null,
    materialId: null,
    materialName: null,
    colorName: null,
    colorHex: null,
    addedByUserId: null,
    addedByName: "micky",
    createdAt: new Date(),
    updatedByName: null,
    updatedAt: new Date()
  });

  it("fragt bei Zubehoer nicht nach Spule oder Nachfuellung", () => {
    const items = [wish("a", "ACCESSORY", "Filter"), wish("f", "FILAMENT", "PLA")];
    assert.deepEqual(undecidedDeliveryIds(items, ["a", "f"]), ["f"]);
  });

  it("fasst Zubehoer und Filament mit gleichem Titel nicht zu einer Position zusammen", () => {
    const groups = groupWishlistByManufacturer([wish("a", "ACCESSORY", "Teil"), wish("f", "FILAMENT", "Teil"), wish("b", "ACCESSORY", "teil")], "de");
    const lines = groups[0]?.lines ?? [];
    assert.equal(lines.length, 2);
    assert.equal(lines.find((line) => line.kind === "ACCESSORY")?.totalQuantity, 2);
  });
});
