import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import "../../src/i18n/index.js";
import { RestockNotifySetting } from "../../src/components/RestockNotifySetting.js";

const nothing = (): void => undefined;

describe("Konto: E-Mail bei Wiederverfuegbarkeit", () => {
  it("zeigt den Schalter mit Erklaerung, an oder aus je nach Stand", () => {
    const on = renderToStaticMarkup(<RestockNotifySetting enabled saving={false} onChange={nothing} />);
    assert.ok(on.includes("E-Mail, wenn ein Wunsch wieder lieferbar ist"));
    assert.match(on, /type="checkbox"[^>]*checked=""/);
    const off = renderToStaticMarkup(<RestockNotifySetting enabled={false} saving={false} onChange={nothing} />);
    assert.ok(!/checked=""/.test(off));
  });

  it("sperrt den Schalter waehrend des Speicherns", () => {
    assert.match(renderToStaticMarkup(<RestockNotifySetting enabled saving onChange={nothing} />), /disabled=""/);
  });
});
