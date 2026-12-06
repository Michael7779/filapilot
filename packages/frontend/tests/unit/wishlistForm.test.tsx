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
  renderToStaticMarkup(<WishlistForm editing={editing} onSaved={async () => undefined} onClose={() => undefined} />);

describe("Wunschliste: Wunsch im eigenen Fenster", () => {
  it("oeffnet das Bearbeiten als Dialog mit Ueberschrift, Speichern und Abbrechen", () => {
    const html = render(item);
    assert.match(html, /role="dialog"/);
    assert.match(html, /aria-modal="true"/);
    assert.ok(html.includes("Wunsch bearbeiten"));
    assert.ok(html.includes("Speichern"));
    assert.ok(html.includes("Abbrechen"));
  });

  it("oeffnet das Hinzufuegen ebenfalls als Dialog, ohne Bearbeiten-Ueberschrift", () => {
    const html = render(null);
    assert.match(html, /role="dialog"/);
    assert.ok(html.includes("Wunsch hinzufügen"));
    assert.ok(!html.includes("Wunsch bearbeiten"));
  });
});
