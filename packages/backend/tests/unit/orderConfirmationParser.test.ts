import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { allocateWishes, unitPriceFromLine } from "@filapilot/shared";
import { decodeEncodedWords, htmlToLines } from "../../src/services/orderMailContent.js";
import { parseMoneyLine, parseOrderConfirmation } from "../../src/services/orderConfirmationParser.js";
import { buildOrderMail, FAKE_CITY, FAKE_ORDER_NUMBER, FAKE_PERSON, FAKE_STREET, STANDARD_ITEMS } from "../helpers/orderMail.js";

describe("Bestellbestaetigung lesen", () => {
  const mail = buildOrderMail({ items: STANDARD_ITEMS, subtotal: "125.35", shipping: "4.90", discountLabel: "Rabatt (WILLKOMMEN)", discount: "2.50" });

  it("liest Bestellnummer aus dem kodierten Betreff und das Datum in deutscher Zeit", () => {
    const order = parseOrderConfirmation(mail);
    assert.equal(order.orderNumber, FAKE_ORDER_NUMBER);
    assert.equal(order.orderedAt, "2026-12-05");
    const night = parseOrderConfirmation(buildOrderMail({ items: STANDARD_ITEMS, subtotal: "1.00", date: "Sat, 05 Dec 2026 23:30:00 +0000" }));
    assert.equal(night.orderedAt, "2026-12-06");
  });

  it("liest jede Position mit Menge, Variante und bezahltem Zeilenbetrag (nicht dem Normalpreis)", () => {
    const { lines } = parseOrderConfirmation(mail);
    assert.deepEqual(
      lines.map((line) => [line.title, line.quantity, line.variant, line.lineTotalCents]),
      [
        ["PLA Matte", 1, "Zitronengelb (11400) / Nachfüllung", 1150],
        ["PLA Basic", 2, "Jade-Weiß (10100) / Nachfüllung / 1 kg", 2299],
        ["ABS", 3, "Filament mit Spule", 3899],
        ["ASA", 1, "Schwarz (45101) / Filament mit Spule", 2499],
        ["PETG Basic", 1, "Yellow(30402) / Filament with spool / 1kg", 1300],
        ["20oz Stainless Steel Tumbler", 1, "20oz Stainless Steel Tumbler - Blue to Silver - YC014 / Laser Engraving", 1389]
      ]
    );
    assert.deepEqual(
      lines.map((line) => line.index),
      [1, 2, 3, 4, 5, 6]
    );
  });

  it("liest Versand und Rabatt aus den Summenzeilen, nicht aus der Adresse", () => {
    const order = parseOrderConfirmation(mail);
    assert.equal(order.shippingCents, 490);
    assert.equal(order.discountCents, 250);
    const plain = parseOrderConfirmation(buildOrderMail({ items: STANDARD_ITEMS, subtotal: "125.35" }));
    assert.equal(plain.shippingCents, 0);
    assert.equal(plain.discountCents, 0);
  });

  it("gibt weder Name noch Adresse der Mail zurueck", () => {
    const text = JSON.stringify(parseOrderConfirmation(mail));
    for (const secret of [FAKE_PERSON, "Erika", FAKE_STREET, FAKE_CITY, "erika@example.com", "Germany"]) {
      assert.equal(text.includes(secret), false, secret);
    }
  });

  it("liest auch eine einteilige Mail mit Base64-Inhalt und eine reine Textfassung", () => {
    const html = "<div>PLA Matte x 2</div><div>Rot (11200) / Nachfüllung</div><div>€20.00 EUR</div><div>Zwischensumme</div><div>€20.00 EUR</div>";
    const base64 = ["Subject: Order EN123456789012", "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "", Buffer.from(html, "utf8").toString("base64")].join("\n");
    const fromBase64 = parseOrderConfirmation(base64);
    assert.equal(fromBase64.orderNumber, "EN123456789012");
    assert.deepEqual(fromBase64.lines.map((line) => [line.title, line.quantity, line.lineTotalCents]), [["PLA Matte", 2, 2000]]);
    const text = ["Subject: x", "Content-Type: text/plain", "", "PLA Matte x 1", "Rot (11200) / Nachfüllung", "€10.00 EUR", "Zwischensumme", "€10.00 EUR"].join("\n");
    assert.equal(parseOrderConfirmation(text).lines.length, 1);
  });

  it("lehnt Dateien ohne Positionen ab (VALIDATION_ERROR), auch leere und fremde Inhalte", () => {
    for (const content of ["", "irgendein Text", "Subject: x\nContent-Type: text/html\n\n<p>Hallo</p>", "<script>alert(1)</script>"]) {
      assert.throws(() => parseOrderConfirmation(content), (err: unknown) => err instanceof Error && err.name === "AppError");
    }
  });

  it("ignoriert Skripte, Formatvorlagen und Tags und uebernimmt keinen HTML-Text unveraendert", () => {
    const lines = htmlToLines('<style>.a{color:red}</style><div onclick="x()">A &amp; B &#252; &lt;b&gt;</div><script>var x = "<div>nicht</div>";</script><p>Ende</p>');
    assert.deepEqual(lines, ["A & B ü <b>", "Ende"]);
  });

  it("begrenzt Positionen, Betraege und Mengen", () => {
    const many = Array.from({ length: 150 }, (_, i) => `<div>PLA Matte x 1</div><div>Farbe${i} (10${String(i).padStart(3, "0")}) / Nachfüllung</div><div>€1.00 EUR</div>`).join("");
    const parsed = parseOrderConfirmation(`Subject: x\nContent-Type: text/html\n\n${many}<div>Zwischensumme</div>`);
    assert.equal(parsed.lines.length, 100);
    assert.equal(parseMoneyLine("€99999.99 EUR"), null);
    assert.deepEqual(parseMoneyLine("-€5,00 EUR"), { negative: true, cents: 500 });
    assert.equal(parseMoneyLine("Rabatt €5.00"), null);
    const huge = parseOrderConfirmation(`Subject: x\nContent-Type: text/html\n\n<div>PLA Matte x 1000</div><div>Rot</div><div>€1.00 EUR</div><div>ABS x 2</div><div>€2.00 EUR</div><div>Zwischensumme</div>`);
    assert.deepEqual(huge.lines.map((line) => line.title), ["ABS"]);
  });

  it("dekodiert kodierte Woerter in Kopfzeilen", () => {
    assert.equal(decodeEncodedWords("=?UTF-8?B?SWhyZSBCZXN0ZWxsdW5nIMO8?="), "Ihre Bestellung ü");
    assert.equal(decodeEncodedWords("=?UTF-8?Q?Gr=C3=BC=C3=9Fe_aus?= =?UTF-8?Q?_Wien?="), "Grüße aus Wien");
    assert.equal(decodeEncodedWords("normal"), "normal");
    assert.equal(decodeEncodedWords("=?kaputt"), "=?kaputt");
  });
});

describe("Bestellbestaetigung: Preis und Verteilung", () => {
  it("rechnet den Einzelpreis ohne Gleitkomma und rundet halbe Cent auf", () => {
    assert.equal(unitPriceFromLine(1150, 1), 1150);
    assert.equal(unitPriceFromLine(2299, 2), 1150);
    assert.equal(unitPriceFromLine(3899, 3), 1300);
    assert.equal(unitPriceFromLine(1000, 3), 333);
    assert.equal(unitPriceFromLine(0, 2), 0);
  });

  const wish = (id: string, quantity: number, inOrder: boolean, day: number): { id: string; quantity: number; inOrder: boolean; createdAt: Date } => ({
    id,
    quantity,
    inOrder,
    createdAt: new Date(`2026-11-${String(day).padStart(2, "0")}T10:00:00Z`)
  });

  it("bedient Wuensche aus der Bestellliste zuerst, dann die aeltesten, und nur ganze Wuensche", () => {
    const wishes = [wish("neu", 1, false, 20), wish("alt", 1, false, 2), wish("liste", 1, true, 25), wish("gross", 5, true, 1)];
    assert.deepEqual(allocateWishes(wishes, 2), { matchedIds: ["liste", "alt"], leftover: 0 });
    assert.deepEqual(allocateWishes(wishes, 3), { matchedIds: ["liste", "alt", "neu"], leftover: 0 });
    assert.deepEqual(allocateWishes(wishes, 9), { matchedIds: ["gross", "liste", "alt", "neu"], leftover: 1 });
    assert.deepEqual(allocateWishes(wishes, 6), { matchedIds: ["gross", "liste"], leftover: 0 });
    assert.deepEqual(allocateWishes(wishes, 1), { matchedIds: ["liste"], leftover: 0 });
    assert.deepEqual(allocateWishes([], 4), { matchedIds: [], leftover: 4 });
    assert.deepEqual(allocateWishes([wish("gross", 5, false, 1)], 3), { matchedIds: [], leftover: 3 });
  });
});

describe("Bestellbestaetigung: Geschenke", () => {
  it("merkt sich 'Geschenk' ueber einer Position (Preis 0) und nur fuer diese eine", () => {
    const items = [
      { title: "PLA Basic", quantity: 1, variant: "Schwarz (10101) / Nachfüllung / 1 kg", paid: "9.00" },
      { title: "PETG Matte", quantity: 1, variant: "Gray(35102) / Filament with spool / 1kg", paid: "0.00", gift: true },
      { title: "PLA Matte", quantity: 1, variant: "Rot (11200) / Nachfüllung", paid: "10.00" }
    ];
    const { lines } = parseOrderConfirmation(buildOrderMail({ items, subtotal: "19.00" }));
    assert.deepEqual(
      lines.map((line) => [line.title, line.variant.startsWith("Gray"), line.lineTotalCents, line.gift]),
      [["PLA Basic", false, 900, false], ["PETG Matte", true, 0, true], ["PLA Matte", false, 1000, false]]
    );
  });
});
