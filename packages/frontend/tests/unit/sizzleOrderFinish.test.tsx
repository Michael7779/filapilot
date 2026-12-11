import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { SizzleWish } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { SizzleOrderView } from "../../src/components/SizzleOrderView.js";
import { sizzleOrderActions } from "../../src/lib/sizzleOrderFinish.js";

const NO_COST = { shippingCents: 0, discountCents: 0, discountBp: 0 };

function wish(id: string, over: Partial<SizzleWish>): SizzleWish {
  return {
    id,
    product: {
      id: "00000000-0000-4000-8000-000000000001",
      productKey: "rub",
      title: "Magic Dust",
      variantTitle: null,
      productType: "Rub",
      imageUrl: null,
      url: "https://example.test/magic-dust",
      priceCents: 990,
      available: true,
      active: true
    },
    quantity: 1,
    note: null,
    status: "OPEN",
    inOrder: true,
    unitPriceCents: 990,
    addedByUserId: null,
    addedByName: "micky",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedByName: null,
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...over
  };
}

describe("SizzleBrothers: Bestellung abschliessen", () => {
  it("markiert nur offene Wuensche der Bestellliste als bestellt", () => {
    const actions = sizzleOrderActions([
      wish("a", { status: "OPEN" }),
      wish("b", { status: "ORDERED" }),
      wish("c", { status: "DONE" }),
      wish("d", { status: "OPEN", inOrder: false })
    ]);
    assert.deepEqual(actions.toOrderIds, ["a"]);
  });

  it("schliesst alle noch nicht erledigten Wuensche der Bestellliste ab, Wuensche ausserhalb bleiben", () => {
    const actions = sizzleOrderActions([
      wish("a", { status: "OPEN" }),
      wish("b", { status: "ORDERED" }),
      wish("c", { status: "DONE" }),
      wish("d", { status: "OPEN", inOrder: false })
    ]);
    assert.deepEqual(actions.toFinishIds, ["a", "b"]);
    assert.equal(actions.orderCount, 3);
  });

  it("zeigt in der Bestellliste die Knoepfe fuer bestellt und abschliessen", () => {
    const html = renderToStaticMarkup(
      <SizzleOrderView wishes={[wish("a", {}), wish("b", { status: "ORDERED" })]} cost={NO_COST} onBulk={() => undefined} onCost={() => undefined} onFinish={() => undefined} />
    );
    assert.match(html, /Alle als bestellt \(1\)/);
    assert.match(html, /Bestellung abschließen und leeren/);
  });

  it("blendet „Alle als bestellt“ aus, wenn alles schon bestellt ist", () => {
    const html = renderToStaticMarkup(
      <SizzleOrderView wishes={[wish("b", { status: "ORDERED" })]} cost={NO_COST} onBulk={() => undefined} onCost={() => undefined} onFinish={() => undefined} />
    );
    assert.doesNotMatch(html, /Alle als bestellt/);
    assert.match(html, /Bestellung abschließen und leeren/);
  });
});
