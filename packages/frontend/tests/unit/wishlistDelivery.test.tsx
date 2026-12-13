import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { groupWishlistByManufacturer, type WishlistItem } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistDeliveryBadge } from "../../src/components/WishlistDeliveryBadge.js";
import { WishlistDeliveryDialog } from "../../src/components/WishlistDeliveryDialog.js";
import { WishlistOrderLineRow } from "../../src/components/WishlistOrderLineRow.js";

function wish(over: Partial<WishlistItem>): WishlistItem {
  return {
    id: "w1",
    kind: "FILAMENT",
    shopUrl: null,
    title: "Bambu Lab PLA Matte Zitronengelb",
    note: null,
    quantity: 1,
    status: "OPEN",
    delivery: "ANY",
    stockedAt: null,
    inOrder: false,
    unitPriceCents: null,
    manufacturerId: "m1",
    manufacturerName: "Bambu Lab",
    materialId: "p1",
    materialName: "PLA Matte",
    colorName: "Zitronengelb",
    colorHex: "#F7D959",
    addedByUserId: null,
    addedByName: "micky",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedByName: null,
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...over
  };
}

function renderLine(item: WishlistItem): string {
  const [group] = groupWishlistByManufacturer([item], "de");
  const line = group?.lines[0];
  assert.ok(line);
  return renderToStaticMarkup(
    <WishlistOrderLineRow line={line} canEdit={() => false} suggestionCents={null} onBulk={() => undefined} onEdit={() => undefined} onRemove={() => undefined} />
  );
}

describe("Lieferform in der Oberflaeche", () => {
  it("zeigt Spule und Nachfuellung als Marke, egal nur als Warnung", () => {
    assert.match(renderToStaticMarkup(<WishlistDeliveryBadge delivery="REFILL" />), /Nachfüllung/);
    assert.match(renderToStaticMarkup(<WishlistDeliveryBadge delivery="SPOOL" />), /Filament mit Spule/);
    assert.equal(renderToStaticMarkup(<WishlistDeliveryBadge delivery="ANY" />), "");
    assert.match(renderToStaticMarkup(<WishlistDeliveryBadge delivery="ANY" warnIfAny />), /noch offen/);
  });

  it("fragt vor der Bestellliste: Spule oder Nachfuellung, mit der Zahl der betroffenen Wuensche und Abbrechen", () => {
    const html = renderToStaticMarkup(<WishlistDeliveryDialog count={3} onChoose={() => undefined} onClose={() => undefined} />);
    assert.match(html, /Spule oder Nachfüllung\?/);
    assert.match(html, /3 Wünsche/);
    assert.match(html, /Filament mit Spule/);
    assert.match(html, /Nachfüllung/);
    assert.match(html, /Abbrechen/);
  });

  it("die Position der Bestellliste bietet die Lieferform zur Auswahl; \"Egal\" ist nur Platzhalter und nicht waehlbar", () => {
    const undecided = renderLine(wish({ delivery: "ANY", inOrder: true }));
    assert.match(undecided, /<option value="ANY" disabled="" selected="">Egal<\/option>/);
    assert.match(undecided, /noch offen/);

    const refill = renderLine(wish({ delivery: "REFILL", inOrder: true }));
    assert.doesNotMatch(refill, /value="ANY"/);
    assert.match(refill, /<option value="REFILL" selected="">Nachfüllung<\/option>/);
    assert.doesNotMatch(refill, /noch offen/);
  });
});
