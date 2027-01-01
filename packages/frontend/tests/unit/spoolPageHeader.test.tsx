import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { BambuConnectionInfo } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { SpoolPageHeader } from "../../src/components/spools/SpoolPageHeader.js";
import { SpoolViewToolbar } from "../../src/components/spools/SpoolViewToolbar.js";

const render = (canEdit: boolean, connected = true): string =>
  renderToStaticMarkup(
    <SpoolPageHeader
      canEdit={canEdit}
      connection={{ connected } as BambuConnectionInfo}
      syncing={false}
      selectedId="a"
      isAll={false}
      spools={[]}
      manufacturers={[]}
      handleSync={async () => undefined}
      setImportOpen={() => undefined}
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

  it("bietet den Import aus der Bambu-Cloud nur an, solange keine Verbindung besteht", () => {
    assert.ok(buttonLabels(render(true, false)).includes("Aus Bambu-Cloud importieren"));
    assert.ok(!buttonLabels(render(true, true)).includes("Aus Bambu-Cloud importieren"));
  });

  it("hat keinen Spoolman-Knopf mehr, der steht als Link bei den Exporten", () => {
    assert.ok(!buttonLabels(render(true, false)).includes("Aus Spoolman importieren"));
  });
});

describe("Spulen-Seite: Spoolman-Link bei den Exporten", () => {
  const toolbar = (onSpoolmanImport?: () => void): string =>
    renderToStaticMarkup(
      <SpoolViewToolbar
        showArchived={false}
        setShowArchived={() => undefined}
        selectedId="a"
        exporting={false}
        handleExport={async () => undefined}
        view="standard"
        setView={() => undefined}
        density="normal"
        setDensity={() => undefined}
        onSpoolmanImport={onSpoolmanImport}
      />
    );

  it("zeigt ihn nur, wenn importiert werden darf", () => {
    assert.ok(buttonLabels(toolbar(() => undefined)).includes("Aus Spoolman importieren"));
    assert.ok(!buttonLabels(toolbar()).includes("Aus Spoolman importieren"));
  });
});
