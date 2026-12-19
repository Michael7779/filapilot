import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { Inventory, SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { SpoolMoveModal } from "../../src/components/SpoolMoveModal.js";
import { moveTargets } from "../../src/lib/moveTargets.js";

const inventory = (id: string, name: string, role: Inventory["role"]): Inventory => ({ id, name, role }) as Inventory;
const all = [inventory("a", "Zuhause", "OWNER"), inventory("b", "Werkstatt", "EDITOR"), inventory("c", "Nur lesen", "VIEWER"), inventory("d", "Büro", "OWNER")];
const spool = (id: string): SpoolWithRelations => ({ id, inventoryId: "a", colorName: "Rot", materialName: "PLA" }) as SpoolWithRelations;

describe("Spulen in ein anderes Lager verschieben", () => {
  it("bietet nur andere Lager mit Schreibrecht an, alphabetisch", () => {
    assert.deepEqual(moveTargets(all, "a", "de").map((entry) => entry.name), ["Büro", "Werkstatt"]);
    assert.deepEqual(moveTargets([all[0] as Inventory], "a", "de"), []);
  });

  it("zeigt im Dialog die Ziel-Auswahl und nennt die Anzahl", () => {
    const html = renderToStaticMarkup(<SpoolMoveModal spools={[spool("1"), spool("2")]} sourceId="a" inventories={all} onClose={() => undefined} onMoved={() => undefined} />);
    assert.ok(html.includes("2 Spulen"));
    assert.ok(html.includes("Werkstatt"));
    assert.ok(!html.includes("Nur lesen"));
    assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it("sagt, wenn es kein passendes Ziel gibt", () => {
    const html = renderToStaticMarkup(<SpoolMoveModal spools={[spool("1")]} sourceId="a" inventories={[all[0] as Inventory]} onClose={() => undefined} onMoved={() => undefined} />);
    assert.ok(!html.includes("<select"));
    assert.ok(html.includes("Es gibt kein anderes Lager"));
  });
});
