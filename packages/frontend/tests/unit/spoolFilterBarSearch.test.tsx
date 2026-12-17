import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { EMPTY_SPOOL_FILTER } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { SpoolFilterBar } from "../../src/components/SpoolFilterBar.js";

const render = (search: string): string =>
  renderToStaticMarkup(<SpoolFilterBar spools={[]} filter={{ ...EMPTY_SPOOL_FILTER, search }} sort="name" onFilterChange={() => undefined} onSortChange={() => undefined} />);

// Das Suchfeld ist am Desktop immer sichtbar (md:block); nur auf dem Handy steckt es hinter dem Knopf "Suche"
describe("Spulenliste: Suchfeld", () => {
  it("steht im Markup, auch wenn es nicht aufgeklappt wurde, und ist nur unterhalb der Desktop-Breite versteckt", () => {
    const html = render("");
    const input = /<input[^>]*type="search"[^>]*>/.exec(html)?.[0] ?? "";
    assert.ok(input !== "", "Suchfeld fehlt");
    assert.match(input, /class="[^"]*\bhidden\b[^"]*\bmd:block\b/);
  });

  it("der Knopf \"Suche\" erscheint nur auf dem Handy", () => {
    const button = /<button[^>]*aria-expanded="false"[^>]*>/.exec(render(""))?.[0] ?? "";
    assert.match(button, /\bmd:hidden\b/);
  });

  it("zeigt den eingegebenen Suchtext", () => {
    assert.ok(render("PLA grau").includes('value="PLA grau"'));
  });
});
