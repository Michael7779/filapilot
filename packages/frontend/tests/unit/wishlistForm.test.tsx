import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { WishlistItem } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { WishlistForm } from "../../src/components/WishlistForm.js";

const item: WishlistItem = {
  id: "w1",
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
  updatedAt: new Date("2026-12-01T10:00:00Z")
};

const render = (editing: WishlistItem | null): string =>
  renderToStaticMarkup(<WishlistForm editing={editing} onSaved={async () => undefined} onCancelEdit={() => undefined} />);

describe("Wunschliste: Formular im Bearbeiten-Modus", () => {
  it("zeigt beim Bearbeiten eine Ueberschrift und den Abbrechen-Knopf", () => {
    const html = render(item);
    assert.ok(html.includes("Wunsch bearbeiten"));
    assert.ok(html.includes("Abbrechen"));
  });

  it("zeigt ohne Bearbeitung keine Bearbeiten-Ueberschrift", () => {
    assert.ok(!render(null).includes("Wunsch bearbeiten"));
  });
});
