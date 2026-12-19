import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { buildSettlementText, computeSettlement, type OrderImportPreview, type WishlistItem } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistOrderImportAccessories } from "../../src/components/WishlistOrderImportAccessories.js";
import { WishlistSettlementView } from "../../src/components/WishlistSettlementView.js";
import { buildImportInput, defaultAccessoryChoices, importReady } from "../../src/lib/orderImport.js";

const preview = (over: Partial<OrderImportPreview> = {}): OrderImportPreview => ({
  orderNumber: "EN000000000000000001",
  orderedAt: "2026-12-05",
  shippingCents: 490,
  discountCents: 0,
  alreadyImported: false,
  accessoriesImported: false,
  lines: [],
  ignoredLines: [],
  accessoryLines: [
    { index: 1, label: "Silicone Tubes", variantLabel: "2m", quantity: 1, lineTotalCents: 621, unitPriceCents: 621, gift: false, suggestedItemId: "w-tube" },
    { index: 2, label: "Luftfilter", variantLabel: "X1", quantity: 2, lineTotalCents: 0, unitPriceCents: 0, gift: true, suggestedItemId: null }
  ],
  accessoryWishes: [
    { itemId: "w-tube", title: "Silicone Tube", quantity: 1, wisherName: "Micky" },
    { itemId: "w-big", title: "Zu gross", quantity: 5, wisherName: "Marcus" }
  ],
  users: [{ id: "u1", name: "Micky" }],
  ...over
});
const NUMBER = "EN000000000000000001";

describe("Zubehoer aus der Bestellbestaetigung: Auswahl", () => {
  it("belegt den passenden Wunsch vor, sonst einen neuen Wunsch fuer mich", () => {
    assert.deepEqual(defaultAccessoryChoices(preview(), "u1"), { 1: { target: "w-tube", forUserId: "u1" }, 2: { target: "new", forUserId: "u1" } });
  });

  it("schickt Zubehoer mit Preis und Ziel; 'nicht uebernehmen' entfaellt", () => {
    const data = preview();
    const choices = { 1: { target: "w-tube", forUserId: "" }, 2: { target: "skip", forUserId: "" } };
    assert.equal(importReady(data, {}, NUMBER, choices), true);
    const input = buildImportInput(data, {}, NUMBER, choices) as { lines: unknown[]; accessories: unknown[] };
    assert.deepEqual(input.accessories, [{ itemId: "w-tube", title: "Silicone Tubes", quantity: 1, unitPriceCents: 621, forUserId: null }]);
    assert.deepEqual(input.lines, []);
  });

  it("ohne etwas zum Uebernehmen geht es nicht", () => {
    const skip = { 1: { target: "skip", forUserId: "" }, 2: { target: "skip", forUserId: "" } };
    assert.equal(importReady(preview(), {}, NUMBER, skip), false);
  });

  it("Nachholen: schon uebernommene Bestellung geht nur mit Zubehoer, ohne Versand; danach nicht mehr", () => {
    const again = preview({ alreadyImported: true });
    const choices = defaultAccessoryChoices(again, "u1");
    assert.equal(importReady(again, {}, NUMBER, choices), true);
    const input = buildImportInput(again, {}, NUMBER, choices) as { lines: unknown[]; shippingCents: number; accessories: unknown[] };
    assert.deepEqual([input.lines.length, input.shippingCents, input.accessories.length], [0, 0, 2]);
    assert.equal(importReady(preview({ alreadyImported: true, accessoriesImported: true }), {}, NUMBER, choices), false);
  });
});

describe("Zubehoer und Geschenke: Anzeige", () => {
  it("bietet passende Wuensche, 'neu' und 'nicht uebernehmen' an - nie einen Wunsch mit groesserer Menge", () => {
    const data = preview();
    const html = renderToStaticMarkup(<WishlistOrderImportAccessories preview={data} choices={defaultAccessoryChoices(data, "u1")} onChange={() => undefined} />);
    assert.ok(html.includes("Silicone Tube (Micky, 1x)"));
    assert.ok(!html.includes("Zu gross"));
    assert.ok(html.includes("Neuen Wunsch anlegen"));
    assert.ok(html.includes("Nicht übernehmen"));
    assert.ok(html.includes("6,21"));
    assert.ok(html.includes("Geschenk"));
  });

  it("zeigt nach vollstaendiger Uebernahme keine Auswahl mehr", () => {
    const data = preview({ alreadyImported: true, accessoriesImported: true });
    const html = renderToStaticMarkup(<WishlistOrderImportAccessories preview={data} choices={defaultAccessoryChoices(data, "u1")} onChange={() => undefined} />);
    assert.equal(html, "");
  });

  const item = (over: Partial<WishlistItem>): WishlistItem =>
    ({ id: "1", title: "PETG Matte Gray", quantity: 1, unitPriceCents: 0, addedByName: "Micky", manufacturerId: null, manufacturerName: null, inOrder: true, kind: "FILAMENT", delivery: "SPOOL", ...over }) as WishlistItem;

  it("Abrechnung: 0 Euro heisst 'Geschenk' und zaehlt nicht als fehlender Preis", () => {
    const html = renderToStaticMarkup(<WishlistSettlementView items={[item({})]} costs={[]} />);
    assert.ok(html.includes("Geschenk"));
    assert.ok(!html.includes("Preis fehlt"));
  });

  it("Abrechnung: jede Position zeigt, ob mit Spule oder Nachfuellung; Zubehoer ohne Angabe", () => {
    const view = (over: Partial<WishlistItem>): string => renderToStaticMarkup(<WishlistSettlementView items={[item(over)]} costs={[]} />);
    assert.ok(view({ delivery: "SPOOL" }).includes("Filament mit Spule"));
    assert.ok(view({ delivery: "REFILL" }).includes("Nachfüllung"));
    assert.ok(view({ delivery: "ANY" }).includes("Spule oder Nachfüllung noch offen"));
    assert.ok(!view({ kind: "ACCESSORY", delivery: "ANY" }).includes("Nachfüllung"));
  });

  it("der Text zum Weiterschicken nennt das Geschenk", () => {
    const labels = { person: "", manufacturer: "", item: "", quantity: "", unitPrice: "", amount: "", extras: "", total: "Gesamt", noManufacturer: "", missingPrice: "Preis fehlt", gift: "Geschenk", delivery: "", withSpool: "Filament mit Spule", refill: "Nachfüllung", deliveryOpen: "" };
    const text = buildSettlementText(computeSettlement([item({})], [], "de"), labels, ",");
    assert.ok(text.includes("1x PETG Matte Gray (Filament mit Spule) (Geschenk)"));
  });
});
