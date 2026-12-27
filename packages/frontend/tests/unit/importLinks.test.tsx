import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { BambuPreviewRow, BambuSyncCandidate } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { SpoolLinkSelect } from "../../src/components/bambuImport/SpoolLinkSelect.js";
import { hasUndecidedLink, initialLinks, linkInput } from "../../src/lib/importLinks.js";

const candidate = (spoolId: string, exact = true, label = "Schwarz"): BambuSyncCandidate => ({
  spoolId,
  label,
  colorHex: "#000000",
  closeColor: exact,
  exact,
  openedRemainingG: null,
  location: null,
  purchasedAt: null,
  purchasePriceCents: null,
  archived: false
});

const row = (cloudId: string, over: Partial<BambuPreviewRow> = {}): BambuPreviewRow => ({
  cloudId,
  vendor: "Bambu Lab",
  materialName: "PLA Basic",
  colorHex: "#000000",
  colorName: "Schwarz",
  remainingG: 1000,
  totalG: 1000,
  status: 0,
  inPrinter: false,
  deviceName: null,
  alreadyImported: false,
  manufacturerExists: true,
  materialExists: true,
  candidates: [],
  others: [],
  ...over
});

describe("Cloud-Import: Zuordnung zu Spulen im Bestand", () => {
  it("gibt jeder von zwei gleichen Cloud-Spulen eine eigene der gleichen Rollen", () => {
    const rolls = [candidate("a"), candidate("b")];
    const links = initialLinks([row("c1", { candidates: rolls }), row("c2", { candidates: rolls })]);
    assert.deepEqual(links, { c1: "a", c2: "b" });
    assert.deepEqual(linkInput(links, ["c1", "c2"]), { c1: "a", c2: "b" });
  });

  it("verlangt eine Wahl, wenn es nur unsichere Vorschlaege gibt, und legt ohne Vorschlag neu an", () => {
    const links = initialLinks([row("c1", { candidates: [candidate("a", false)] }), row("c2"), row("c3", { alreadyImported: true })]);
    assert.deepEqual(links, { c1: "", c2: "new" });
    assert.equal(hasUndecidedLink(links, ["c1"]), true);
    assert.equal(hasUndecidedLink(links, ["c2", "c3"]), false);
    assert.deepEqual(linkInput(links, ["c2", "c3"]), {});
  });

  it("zeigt Vorschlaege und weitere Spulen und sperrt schon vergebene", () => {
    const current = row("c1", { candidates: [candidate("a")], others: [{ spoolId: "z", label: "Anton Rot" }] });
    const html = renderToStaticMarkup(<SpoolLinkSelect row={current} links={{ c1: "a", c2: "z" }} onChange={() => undefined} />);
    assert.match(html, /Welche Spule im Bestand ist das\?/);
    assert.match(html, /Keine davon, neu anlegen/);
    assert.match(html, /<option value="z" disabled="">Anton Rot/);
    assert.match(html, /<option value="a" selected="">Schwarz/);
  });
});
