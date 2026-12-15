import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  bambuShopHandle,
  bambuShopProductUrl,
  bambuShopVariantUrl,
  parseShopVariantName,
  shopColorKey,
  wishlistAvailability,
  wishlistShopInfo,
  type BambuShopState,
  type ShopVariant
} from "@filapilot/shared";
import { extractShopVariants, priceTextToCents } from "../../src/services/bambuShopService.js";

// Verkleinerte Produktseite: die Angebote stehen, wie in der echten Seite, mit maskierten Anfuehrungszeichen (\") im Seitentext.
function offer(name: string, price: string, availability: string, id = "1"): string {
  return `{\\"@type\\": \\"Product\\", \\"sku\\": \\"42996742750427\\", \\"name\\": \\"${name}\\", \\"offers\\": {\\"@type\\": \\"Offer\\", \\"url\\": \\"https://eu.store.bambulab.com/products/pla-matte?id=${id}\\", \\"priceCurrency\\": \\"EUR\\", \\"price\\": ${price}, \\"itemCondition\\": \\"https://schema.org/NewCondition\\", \\"availability\\": \\"https://schema.org/${availability}\\"}}`;
}

const esc = (text: string): string => text.replaceAll('"', '\\"');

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
      { color: "Anthrazit", delivery: "REFILL", priceCents: 1699, available: true, id: "1", restockAt: null },
      { color: "Anthrazit", delivery: "SPOOL", priceCents: 1999, available: true, id: "1", restockAt: null },
      { color: "Knochenweiß", delivery: "REFILL", priceCents: 1699, available: false, id: "1", restockAt: null },
      { color: "Klar", delivery: "SPOOL", priceCents: 2519, available: true, id: "1", restockAt: null }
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

  it("liest die Nummer der Variante aus der Adresse und nennt keine, wenn die Adresse keine hat", () => {
    const text = [offer("PLA Matte - Rot (11200) / Nachfüllung", "16.99", "InStock", "53926028607836"), offer("PLA Matte - Blau (11300) / Nachfüllung", "16.99", "InStock", "abc")].join(" ");
    assert.deepEqual(
      extractShopVariants(text).map((variant) => variant.id),
      ["53926028607836", null]
    );
  });

  it("liest den Termin ausverkaufter Varianten, auch wenn die Seitendaten mitten im Wert getrennt sind", () => {
    const sold = (id: string, eta: string): string => esc(`{"id":"${id}","price":16.99,"mediaFile":"$16f","isSoldOut":true,"eta":${eta},"outOfStockMsg":""}`);
    const split = esc('{"id":"53926028700003","price":16.99,"isSoldOut":true,"eta":"17973503990') + '"])</script><script>self.__next_f.push([1,"' + esc('00","outOfStockMsg":""}');
    const text = [
      offer("PLA Matte - Knochenweiß (11103) / Nachfüllung / 1 kg", "16.99", "OutOfStock", "53926028700001"),
      offer("PLA Matte - Pflaume (11204) / Nachfüllung / 1 kg", "16.99", "OutOfStock", "53926028700002"),
      offer("PLA Matte - Sakura-Rosa (11201) / Nachfüllung / 1 kg", "16.99", "OutOfStock", "53926028700003"),
      offer("PLA Matte - Anthrazit (11101) / Nachfüllung / 1 kg", "16.99", "InStock", "53926028700004"),
      sold("53926028700001", '"1796918399000"'),
      sold("53926028700002", "null"),
      split,
      esc('{"id":"53926028700004","price":16.99,"isSoldOut":false,"eta":null}')
    ].join(" ");
    assert.deepEqual(
      extractShopVariants(text).map((variant) => variant.restockAt),
      [new Date(1796918399000).toISOString(), null, new Date(1797350399000).toISOString(), null]
    );
  });

  it("ignoriert Termine, die keine Zeitangabe in Millisekunden sind, und Termine lieferbarer Varianten", () => {
    const text = [
      offer("PLA Matte - Rot (11200) / Nachfüllung", "16.99", "OutOfStock", "53926028700001"),
      offer("PLA Matte - Blau (11300) / Nachfüllung", "16.99", "InStock", "53926028700002"),
      esc('{"id":"53926028700001","isSoldOut":true,"eta":"1796918399"}'),
      esc('{"id":"53926028700002","isSoldOut":true,"eta":"1796918399000"}')
    ].join(" ");
    assert.deepEqual(
      extractShopVariants(text).map((variant) => variant.restockAt),
      [null, null]
    );
  });

  it("liest auch reduzierte Artikel, bei denen hinter der Verfuegbarkeit der durchgestrichene Preis folgt, und nimmt den aktuellen Preis", () => {
    const discounted = (name: string, price: string, strike: string, availability: string, id: string): string =>
      esc(
        `{"@type": "Product", "name": "${name}", "offers": {"@type": "Offer", "url": "https://eu.store.bambulab.com/products/tpu-for-ams?id=${id}", "priceCurrency": "EUR", "price": ${price}, "itemCondition": "https://schema.org/NewCondition", "availability": "https://schema.org/${availability}", "priceSpecification": {"@type": "UnitPriceSpecification", "priceType": "https://schema.org/StrikethroughPrice", "price": ${strike}, "priceCurrency": "EUR"}}}`
      );
    const text = [
      discounted("TPU for AMS - Schwarz (53101) / Filament mit Spule / 1 kg", "23.99", "39.99", "OutOfStock", "53421837386076"),
      discounted("TPU for AMS - Schwarz (53101) / Nachfüllpackung / 1 kg", "21.59", "35.99", "InStock", "680212034153209858")
    ].join(" ");
    assert.deepEqual(extractShopVariants(text), [
      { color: "Schwarz", delivery: "SPOOL", priceCents: 2399, available: false, id: "53421837386076", restockAt: null },
      { color: "Schwarz", delivery: "REFILL", priceCents: 2159, available: true, id: "680212034153209858", restockAt: null }
    ]);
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

  it("baut die Adresse einer Variante nur aus einer reinen Zahl und sonst die der Produktseite", () => {
    assert.equal(bambuShopVariantUrl("pla-matte", "53926028607836"), "https://eu.store.bambulab.com/de/products/pla-matte?id=53926028607836");
    assert.equal(bambuShopVariantUrl("pla-matte", null), "https://eu.store.bambulab.com/de/products/pla-matte");
    assert.equal(bambuShopVariantUrl("pla-matte", "1&x=2"), "https://eu.store.bambulab.com/de/products/pla-matte");
    assert.equal(bambuShopVariantUrl("pla-matte", ""), "https://eu.store.bambulab.com/de/products/pla-matte");
  });
});

describe("Bambu-Shop: Lieferbarkeit eines Wunsches", () => {
  const variants: ShopVariant[] = [
    { color: "Anthrazit", delivery: "REFILL", priceCents: 1699, available: true, id: "101", restockAt: null },
    { color: "Anthrazit", delivery: "SPOOL", priceCents: 1999, available: false, id: "102", restockAt: "2026-12-10T15:59:59.000Z" },
    { color: "Knochenweiß", delivery: "REFILL", priceCents: 1699, available: false, id: "103", restockAt: null },
    { color: "Sakura-Rosa", delivery: "REFILL", priceCents: 1699, available: false, id: "104", restockAt: "2026-12-16T15:59:59.000Z" },
    { color: "Sakura-Rosa", delivery: "SPOOL", priceCents: 1999, available: false, id: "105", restockAt: "2026-12-12T15:59:59.000Z" },
    { color: "Pflaume", delivery: "REFILL", priceCents: 1699, available: false, id: null, restockAt: null }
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

  describe("Link und Termin zur Wiederverfuegbarkeit", () => {
    const base = "https://eu.store.bambulab.com/de/products/pla-matte";
    const now = Date.parse("2026-12-07T10:00:00.000Z");
    const info = (over: Partial<Parameters<typeof wishlistAvailability>[0]>, at = now): ReturnType<typeof wishlistShopInfo> => wishlistShopInfo(wish(over), state, at);

    it("verlinkt die passende Variante und nennt den Termin nur bei ausverkauft", () => {
      assert.deepEqual(info({}), { availability: "IN_STOCK", url: `${base}?id=101`, restockAt: null, priceCents: null, needsVariant: false });
      assert.deepEqual(info({ delivery: "SPOOL" }), { availability: "SOLD_OUT", url: `${base}?id=102`, restockAt: "2026-12-10T15:59:59.000Z", priceCents: null, needsVariant: false });
    });

    it("nimmt bei mehreren passenden Varianten den fruehesten Termin und verlinkt die erste", () => {
      assert.deepEqual(info({ colorName: "Sakura-Rosa", delivery: "ANY" }), { availability: "SOLD_OUT", url: `${base}?id=104`, restockAt: "2026-12-12T15:59:59.000Z", priceCents: null, needsVariant: false });
      assert.equal(info({ colorName: "Anthrazit", delivery: "ANY" }).restockAt, null);
    });

    it("nennt keinen Termin, der schon vorbei ist oder den der Shop nicht nennt, und faellt ohne Nummer auf die Produktseite zurueck", () => {
      assert.equal(info({ delivery: "SPOOL" }, Date.parse("2026-12-11T00:00:00.000Z")).restockAt, null);
      assert.deepEqual(info({ colorName: "Pflaume" }), { availability: "SOLD_OUT", url: base, restockAt: null, priceCents: null, needsVariant: false });
      assert.deepEqual(info({ colorName: "Neonrosa" }), { availability: "NOT_LISTED", url: base, restockAt: null, priceCents: null, needsVariant: false });
    });

    it("kennt ohne Bambu-Produktseite keinen Link", () => {
      assert.deepEqual(info({ manufacturerName: "Anderer" }), { availability: "UNKNOWN", url: null, restockAt: null, priceCents: null, needsVariant: false });
      assert.deepEqual(info({ materialName: "Gibt es nicht" }), { availability: "UNKNOWN", url: null, restockAt: null, priceCents: null, needsVariant: false });
    });
  });
});
