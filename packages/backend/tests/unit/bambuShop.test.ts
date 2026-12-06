import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  bambuShopHandle,
  bambuShopProductUrl,
  parseShopVariantName,
  shopColorKey,
  wishlistAvailability,
  type BambuShopState,
  type ShopVariant
} from "@filapilot/shared";
import { extractShopVariants, priceTextToCents } from "../../src/services/bambuShopService.js";

// Verkleinerte Produktseite: die Angebote stehen, wie in der echten Seite, mit maskierten Anfuehrungszeichen (\") im Seitentext.
function offer(name: string, price: string, availability: string): string {
  return `{\\"@type\\": \\"Product\\", \\"sku\\": \\"42996742750427\\", \\"name\\": \\"${name}\\", \\"offers\\": {\\"@type\\": \\"Offer\\", \\"url\\": \\"https://eu.store.bambulab.com/products/pla-matte?id=1\\", \\"priceCurrency\\": \\"EUR\\", \\"price\\": ${price}, \\"itemCondition\\": \\"https://schema.org/NewCondition\\", \\"availability\\": \\"https://schema.org/${availability}\\"}}`;
}

const PAGE = `<html><body>noise ${[
  offer("PLA Matte - Anthrazit (11101) / Nachfüllung / 1 kg", "16.99", "InStock"),
  offer("PLA Matte - Anthrazit (11101) / Filament mit Spule / 1 kg", "19.99", "InStock"),
  offer("PLA Matte - Knochenweiß (11103) / Nachfüllung / 1 kg", "16.99", "OutOfStock"),
  offer("PVA - Filament mit Spule / 0,5 kg / Klar (66400)", "25.19", "InStock"),
  offer("PLA Matte - Anthrazit (11101) / Nachfüllung / 1 kg", "16.99", "InStock")
].join(" , ")} noise</body></html>`;

describe("Bambu-Shop: Produktseiten lesen", () => {
  it("liest Name, Preis und Verfuegbarkeit jeder Variante und ignoriert doppelte Eintraege", () => {
    const variants = extractShopVariants(PAGE);
    assert.deepEqual(variants, [
      { color: "Anthrazit", delivery: "REFILL", priceCents: 1699, available: true },
      { color: "Anthrazit", delivery: "SPOOL", priceCents: 1999, available: true },
      { color: "Knochenweiß", delivery: "REFILL", priceCents: 1699, available: false },
      { color: "Klar", delivery: "SPOOL", priceCents: 2519, available: true }
    ]);
  });

  it("liest auch unmaskierte Angebote und liefert bei einer Seite ohne Angebote eine leere Liste (z.B. eine Pruefseite)", () => {
    assert.equal(extractShopVariants(PAGE.replaceAll('\\"', '"')).length, 4);
    assert.deepEqual(extractShopVariants("<html><title>Just a moment...</title></html>"), []);
  });

  it("ueberspringt Angebote mit unlesbarem Preis und begrenzt die Anzahl", () => {
    const broken = offer("PLA Matte - Rot (11200) / Nachfüllung", "abc", "InStock");
    assert.deepEqual(extractShopVariants(broken), []);
    const many = Array.from({ length: 500 }, (_, i) => offer(`PLA Matte - Farbe${i} (11${String(i).padStart(3, "0")}) / Nachfüllung`, "16.99", "InStock")).join(" ");
    assert.equal(extractShopVariants(many).length, 400);
  });

  it("zaehlt nur InStock als lieferbar", () => {
    const text = [offer("PLA Basic - Rot (10200) / Nachfüllung", "16.99", "PreOrder"), offer("PLA Basic - Blau (10600) / Nachfüllung", "16.99", "SoldOut")].join(" ");
    assert.deepEqual(
      extractShopVariants(text).map((variant) => variant.available),
      [false, false]
    );
  });

  it("rechnet Preise exakt in Cent", () => {
    assert.equal(priceTextToCents("16.99"), 1699);
    assert.equal(priceTextToCents("9"), 900);
    assert.equal(priceTextToCents("9.5"), 950);
    assert.equal(priceTextToCents("1.234"), null);
    assert.equal(priceTextToCents("x"), null);
  });
});

describe("Bambu-Shop: Namen der Varianten und Zuordnung", () => {
  it("erkennt Farbe und Lieferform in deutschen und englischen Namen", () => {
    assert.deepEqual(parseShopVariantName("PLA Matte - Anthrazit (11101) / Nachfüllung / 1 kg"), { color: "Anthrazit", delivery: "REFILL" });
    assert.deepEqual(parseShopVariantName("PETG Basic - Orange (30301) / Nachfüllpackung / 1 kg"), { color: "Orange", delivery: "REFILL" });
    assert.deepEqual(parseShopVariantName("PLA Silk+ - Titangrau (13108) / Filament mit Spool / 1 kg"), { color: "Titangrau", delivery: "SPOOL" });
    assert.deepEqual(parseShopVariantName("PETG Matte - Black(35101) / Refill / 1kg"), { color: "Black", delivery: "REFILL" });
    assert.deepEqual(parseShopVariantName("PETG Matte - Black(35101) / Filament with spool / 1kg"), { color: "Black", delivery: "SPOOL" });
    assert.deepEqual(parseShopVariantName("PVA - Filament mit Spule / 0,5 kg / Klar (66400)"), { color: "Klar", delivery: "SPOOL" });
    assert.deepEqual(parseShopVariantName("Irgendein Zubehoer"), { color: null, delivery: null });
  });

  it("vergleicht Farbnamen ohne Gross-/Kleinschreibung, Umlaute und Satzzeichen", () => {
    assert.equal(shopColorKey("Jade-Weiß"), shopColorKey("jade weiss"));
    assert.equal(shopColorKey("Grün"), "grun");
    assert.notEqual(shopColorKey("Rot"), shopColorKey("Dunkelrot"));
  });

  it("kennt Produktseiten nur fuer Bambu-Lab-Materialien und baut die Adresse aus der festen Liste", () => {
    assert.equal(bambuShopHandle("Bambu Lab", "PLA Matte"), "pla-matte");
    assert.equal(bambuShopHandle("Bambu Lab", "PLA Basic"), "pla-basic-filament");
    assert.equal(bambuShopHandle("Anderer Hersteller", "PLA Matte"), null);
    assert.equal(bambuShopHandle("Bambu Lab", "Gibt es nicht"), null);
    assert.equal(bambuShopHandle("Bambu Lab", "constructor"), null);
    assert.equal(bambuShopHandle(null, "PLA Matte"), null);
    assert.equal(bambuShopProductUrl("pla-matte"), "https://eu.store.bambulab.com/de/products/pla-matte");
  });
});

describe("Bambu-Shop: Lieferbarkeit eines Wunsches", () => {
  const variants: ShopVariant[] = [
    { color: "Anthrazit", delivery: "REFILL", priceCents: 1699, available: true },
    { color: "Anthrazit", delivery: "SPOOL", priceCents: 1999, available: false },
    { color: "Knochenweiß", delivery: "REFILL", priceCents: 1699, available: false }
  ];
  const state: BambuShopState = { checkedAt: "2026-12-06T10:00:00.000Z", products: { "pla-matte": { checkedAt: "2026-12-06T10:00:00.000Z", variants } } };
  const wish = (over: Partial<Parameters<typeof wishlistAvailability>[0]>): Parameters<typeof wishlistAvailability>[0] => ({
    manufacturerName: "Bambu Lab",
    materialName: "PLA Matte",
    colorName: "Anthrazit",
    delivery: "REFILL",
    ...over
  });

  it("beachtet die gewuenschte Lieferform", () => {
    assert.equal(wishlistAvailability(wish({}), state), "IN_STOCK");
    assert.equal(wishlistAvailability(wish({ delivery: "SPOOL" }), state), "SOLD_OUT");
    assert.equal(wishlistAvailability(wish({ delivery: "ANY" }), state), "IN_STOCK");
    assert.equal(wishlistAvailability(wish({ colorName: "knochenweiss", delivery: "ANY" }), state), "SOLD_OUT");
  });

  it("meldet Farben ohne Eintrag als nicht gefunden und alles Unklare als unbekannt", () => {
    assert.equal(wishlistAvailability(wish({ colorName: "Neonrosa" }), state), "NOT_LISTED");
    assert.equal(wishlistAvailability(wish({ colorName: "Knochenweiß", delivery: "SPOOL" }), state), "NOT_LISTED");
    assert.equal(wishlistAvailability(wish({ colorName: null }), state), "UNKNOWN");
    assert.equal(wishlistAvailability(wish({ materialName: "PLA Basic" }), state), "UNKNOWN");
    assert.equal(wishlistAvailability(wish({ manufacturerName: "Anderer" }), state), "UNKNOWN");
    assert.equal(wishlistAvailability(wish({}), null), "UNKNOWN");
  });
});
