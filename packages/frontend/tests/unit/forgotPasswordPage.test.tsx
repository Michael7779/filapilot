import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import "../../src/i18n/index.js";
import { ForgotPasswordPage } from "../../src/pages/ForgotPasswordPage.js";

describe("Passwort vergessen", () => {
  it("sagt, was ohne E-Mail zu tun ist", () => {
    const html = renderToStaticMarkup(<ForgotPasswordPage />);
    assert.ok(html.includes("Keine E-Mail angekommen?"));
    assert.ok(html.includes("Einstellungen → Benutzer"));
    assert.ok(html.includes("Installationsanleitung"));
  });
});
