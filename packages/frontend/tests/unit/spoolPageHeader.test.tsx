import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { BambuConnectionInfo } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { SpoolPageHeader } from "../../src/components/spools/SpoolPageHeader.js";

const connection = { connected: true } as BambuConnectionInfo;
const render = (canEdit: boolean): string =>
  renderToStaticMarkup(
    <SpoolPageHeader
      canEdit={canEdit}
      connection={connection}
      syncing={false}
      selectedId="a"
      isAll={false}
      spools={[]}
      manufacturers={[]}
      handleSync={async () => undefined}
      setImportOpen={() => undefined}
      setSpoolmanImportOpen={() => undefined}
      setBulkOpen={() => undefined}
      load={async () => undefined}
      openCreate={() => undefined}
      onPrintSheet={() => undefined}
    />
  );
const buttonLabels = (html: string): string[] => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((match) => match[1] ?? "");

describe("Spulen-Seite: Knoepfe im Kopf", () => {
  it("stellt Druckdatei pruefen und Inventurliste drucken direkt neben Aus Cloud aktualisieren", () => {
    assert.deepEqual(buttonLabels(render(true)).slice(0, 3), ["Aus Cloud aktualisieren", "Druckdatei prüfen", "Inventurliste drucken"]);
  });

  it("zeigt beide auch Betrachtern, aber keine Knoepfe zum Aendern", () => {
    const labels = buttonLabels(render(false));
    assert.ok(labels.includes("Druckdatei prüfen"));
    assert.ok(labels.includes("Inventurliste drucken"));
    assert.ok(!labels.includes("Neue Spule"));
    assert.ok(!labels.includes("Aus Bambu-Cloud importieren"));
  });
});
