import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import "../../src/i18n/index.js";
import { LoginStep } from "../../src/components/bambuImport/LoginStep.js";

const render = (onRemove?: () => void): string =>
  renderToStaticMarkup(
    <LoginStep
      account=""
      setAccount={() => undefined}
      password=""
      setPassword={() => undefined}
      region="global"
      setRegion={() => undefined}
      remember
      setRemember={() => undefined}
      isOwner
      busy={false}
      fileInput={{ current: null }}
      handleLogin={async () => undefined}
      handleFile={async () => undefined}
      close={() => undefined}
      onRemove={onRemove}
    />
  );

describe("Bambu-Anmeldung nach abgelaufener Verbindung", () => {
  it("bietet an, die abgelaufene Verbindung zu entfernen - sonst nicht", () => {
    assert.match(render(() => undefined), /<button[^>]*>Verbindung entfernen<\/button>/);
    assert.doesNotMatch(render(), /Verbindung entfernen/);
  });
});
