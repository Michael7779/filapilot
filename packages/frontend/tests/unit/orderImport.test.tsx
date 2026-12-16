import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { OrderImportPreview, OrderImportPreviewLine } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistFileDrop } from "../../src/components/WishlistFileDrop.js";
import { WishlistOrderImportList } from "../../src/components/WishlistOrderImportList.js";
import { buildImportInput, defaultImportChoices, importReady, isValidOrderNumber, toDeliveryChoice } from "../../src/lib/orderImport.js";

function line(over: Partial<OrderImportPreviewLine>): OrderImportPreviewLine {
  return {
    index: 1,
    materialLabel: "PLA Matte",
    quantity: 2,
    variantLabel: "Zitronengelb (11400) / Nachfüllung",
    lineTotalCents: 2299,
    unitPriceCents: 1150,
    materialId: "11111111-1111-4111-8111-111111111111",
    materialName: "PLA Matte",
    colorName: "Zitronengelb",
    colorHex: "#F7D959",
    delivery: "REFILL",
    colorOptions: [
      { name: "Zitronengelb", hex: "#F7D959" },
      { name: "Anthrazit", hex: "#000000" }
    ],
    problems: [],
    matches: [{ itemId: "w1", wisherName: "anna", quantity: 1 }],
    leftover: 1,
    gift: false,
    ...over
  };
}

function preview(lines: OrderImportPreviewLine[], over: Partial<OrderImportPreview> = {}): OrderImportPreview {
  return {
    orderNumber: "EN000000000000000001",
    orderedAt: "2026-12-05",
    shippingCents: 490,
    discountCents: 0,
    alreadyImported: false,
    lines,
    ignoredLines: ["Tumbler x 1"],
    accessoryLines: [],
    accessoryWishes: [],
    accessoriesImported: false,
    users: [
      { id: "u-ben", name: "ben" },
      { id: "u-anna", name: "anna" }
    ],
    ...over
  };
}

describe("Bestellbestaetigung hochladen: Auswahl und Eingabe", () => {
  it("belegt Farbe und Lieferform aus der Vorschau vor und nimmt den angemeldeten Nutzer als 'fuer wen'", () => {
    const data = preview([line({}), line({ index: 2, colorName: null, delivery: null, problems: ["NO_COLOR", "NO_DELIVERY"] })]);
    assert.deepEqual(defaultImportChoices(data, "u-anna"), {
      1: { colorName: "Zitronengelb", delivery: "REFILL", forUserId: "u-anna" },
      2: { colorName: "", delivery: "", forUserId: "u-anna" }
    });
    assert.equal(defaultImportChoices(data, "u-fremd")[1]?.forUserId, "");
    assert.equal(defaultImportChoices(data, null)[1]?.forUserId, "");
  });

  it("erlaubt das Uebernehmen erst, wenn jede Position Farbe und Lieferform hat, die Nummer stimmt und die Bestellung neu ist", () => {
    const data = preview([line({}), line({ index: 2, colorName: null, delivery: null, problems: ["NO_COLOR", "NO_DELIVERY"] })]);
    const choices = defaultImportChoices(data, "u-anna");
    assert.equal(importReady(data, choices, "EN000000000000000001"), false);
    const filled = { ...choices, 2: { colorName: "Anthrazit", delivery: toDeliveryChoice("SPOOL"), forUserId: "" } };
    assert.equal(importReady(data, filled, "EN000000000000000001"), true);
    assert.equal(importReady(data, filled, "x"), false);
    assert.equal(importReady({ ...data, alreadyImported: true }, filled, "EN000000000000000001"), false);
    assert.equal(importReady(preview([]), {}, "EN000000000000000001"), false);
    assert.equal(isValidOrderNumber(" EN123456 "), true);
    assert.equal(isValidOrderNumber("EN 12"), false);
    assert.equal(toDeliveryChoice("irgendwas"), "");
  });

  it("baut die Eingabe der Uebernahme aus Vorschau und Auswahl", () => {
    const data = preview([line({}), line({ index: 2, colorName: null, delivery: null, quantity: 3, unitPriceCents: 1300, problems: ["NO_COLOR", "NO_DELIVERY"] })]);
    const choices = { ...defaultImportChoices(data, "u-anna"), 2: { colorName: " Anthrazit ", delivery: "SPOOL" as const, forUserId: "" } };
    assert.deepEqual(buildImportInput(data, choices, " EN000000000000000001 "), {
      orderNumber: "EN000000000000000001",
      orderedAt: "2026-12-05",
      shippingCents: 490,
      discountCents: 0,
      lines: [
        { materialId: "11111111-1111-4111-8111-111111111111", colorName: "Zitronengelb", quantity: 2, delivery: "REFILL", unitPriceCents: 1150, forUserId: "u-anna" },
        { materialId: "11111111-1111-4111-8111-111111111111", colorName: "Anthrazit", quantity: 3, delivery: "SPOOL", unitPriceCents: 1300, forUserId: null }
      ],
      accessories: []
    });
  });
});

describe("Bestellbestaetigung hochladen: Liste", () => {
  it("zeigt Menge, Preis, erfuellte Wuensche, den Rest mit 'fuer wen' (alphabetisch) und nicht uebernommene Ware", () => {
    const data = preview([line({})]);
    const html = renderToStaticMarkup(<WishlistOrderImportList preview={data} choices={defaultImportChoices(data, "u-anna")} onChange={() => undefined} />);
    assert.match(html, /2x/);
    assert.match(html, /11,50/);
    assert.match(html, /Erfüllt die Wünsche von: anna \(1x\)/);
    assert.match(html, /1 ohne Wunsch, neuer Wunsch für:/);
    assert.ok(html.indexOf(">anna<") < html.indexOf(">ben<"));
    assert.match(html, /<option value="u-anna" selected="">anna<\/option>/);
    assert.match(html, /Nicht übernommen \(Material nicht in den Stammdaten\): Tumbler x 1/);
  });

  it("zeigt bei nicht erkannter Farbe eine alphabetische Auswahl und bei fehlender Lieferform den Platzhalter", () => {
    const data = preview([line({ colorName: null, delivery: null, matches: [], leftover: 2, problems: ["NO_COLOR", "NO_DELIVERY"] })]);
    const html = renderToStaticMarkup(<WishlistOrderImportList preview={data} choices={defaultImportChoices(data, null)} onChange={() => undefined} />);
    assert.match(html, /Farbe wählen/);
    assert.ok(html.indexOf(">Anthrazit<") < html.indexOf(">Zitronengelb<"));
    assert.match(html, /Spule oder Nachfüllung …/);
    assert.match(html, /Welche Wünsche dazu gehören, wird beim Übernehmen festgestellt/);
  });

  it("bietet ohne Farbliste ein Textfeld an", () => {
    const data = preview([line({ colorName: null, colorOptions: [], problems: ["NO_COLOR"] })]);
    const html = renderToStaticMarkup(<WishlistOrderImportList preview={data} choices={defaultImportChoices(data, null)} onChange={() => undefined} />);
    assert.match(html, /placeholder="Farbe eintragen"/);
  });
});

describe("Bestellbestaetigung hochladen: Ablagefeld", () => {
  it("zeigt ein deutliches Feld zum Ablegen oder Anklicken und danach den Dateinamen", () => {
    const empty = renderToStaticMarkup(<WishlistFileDrop accept=".eml" disabled={false} fileName={null} onFile={() => undefined} />);
    assert.match(empty, /Bestellbestätigung hier ablegen oder anklicken/);
    assert.match(empty, /E-Mail-Datei \(\.eml\) ziehen oder zum Auswählen klicken/);
    assert.match(empty, /border-dashed/);
    assert.match(empty, /type="file"[^>]*accept="\.eml"/);
    const chosen = renderToStaticMarkup(<WishlistFileDrop accept=".eml" disabled={true} fileName="bestellung.eml" onFile={() => undefined} />);
    assert.match(chosen, /bestellung\.eml/);
    assert.match(chosen, /disabled=""/);
  });
});
