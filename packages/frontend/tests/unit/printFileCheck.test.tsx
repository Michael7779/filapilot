import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { PrintFileCheckModal } from "../../src/components/printFile/PrintFileCheckModal.js";
import { PrintFileResult } from "../../src/components/printFile/PrintFileResult.js";
import type { FileFilament } from "../../src/lib/printFile/readPrintFile.js";

const spool = (id: string, values: Partial<SpoolWithRelations> = {}): SpoolWithRelations =>
  ({
    id,
    inventoryId: "a",
    inventoryName: "Werkstatt",
    manufacturerId: "bambu",
    manufacturerName: "Bambu Lab",
    materialId: "petg",
    materialName: "PETG Basic",
    colorName: "Schwarz",
    colorHex: "#000000",
    remainingWeightG: 500,
    location: null,
    openedAt: new Date(),
    archivedAt: null,
    ...values
  }) as SpoolWithRelations;

const filament: FileFilament = { slot: 1, type: "PETG", name: "Bambu PETG Basic", colorHex: "#000000", grams: 77.55 };
const render = (spools: SpoolWithRelations[], chosen: string[], isAll = false): string =>
  renderToStaticMarkup(<PrintFileResult filaments={[filament]} chosen={chosen} spools={spools} isAll={isAll} onChoose={() => undefined} />);

describe("Druckdatei pruefen: Anzeige", () => {
  it("fragt nach der Datei und sagt, dass sie das Geraet nicht verlaesst", () => {
    const html = renderToStaticMarkup(<PrintFileCheckModal spools={[]} isAll={false} onClose={() => undefined} />);
    assert.ok(html.includes("Druckdatei prüfen"));
    assert.ok(html.includes("nicht hochgeladen"));
    assert.match(html, /<input[^>]*type="file"[^>]*accept="\.3mf,\.gcode,\.gco,\.g"/);
    assert.ok(!html.includes("<select"));
  });

  it("zeigt Menge, gewaehlte Spule und den Rest danach", () => {
    const html = render([spool("1")], ["1"]);
    assert.ok(html.includes("Bambu PETG Basic"));
    assert.ok(html.includes("77,6 g"));
    assert.match(html, /<option value="1" selected="">PETG Basic Schwarz \(Bambu Lab\) · 500 g<\/option>/);
    assert.ok(html.includes("Reicht – danach bleiben etwa 422,5 g."));
    assert.ok(html.includes("Alle Filamente reichen."));
  });

  it("sagt, wie viel fehlt und dass eine weitere Spule hilft", () => {
    const html = render([spool("1", { remainingWeightG: 50 }), spool("2", { remainingWeightG: 300 })], ["1"]);
    assert.ok(html.includes("Reicht nicht – es fehlen 27,6 g."));
    assert.ok(html.includes("Mit 1 weiteren Spule desselben Filaments reicht es."));
    assert.ok(!html.includes("Alle Filamente reichen."));
  });

  it("sortiert die Auswahl alphabetisch und nennt Lagerort, Lager und ungeoeffnet", () => {
    const html = render(
      [spool("z", { colorName: "Weiß", location: "Regal 2" }), spool("a", { colorName: "Blau", openedAt: null })],
      ["z"],
      true
    );
    const labels = [...html.matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map((match) => match[1]);
    assert.deepEqual(labels, [
      "Bitte auswählen",
      "PETG Basic Blau (Bambu Lab) · 500 g · ungeöffnet · Werkstatt",
      "PETG Basic Weiß (Bambu Lab) · 500 g · Regal 2 · Werkstatt"
    ]);
  });

  it("weist darauf hin, wenn keine Spule dieser Art da ist, und bietet alle an", () => {
    const html = render([spool("1", { materialName: "PLA Basic" })], [""]);
    assert.ok(html.includes("Keine PETG-Spule im Bestand"));
    assert.ok(html.includes("PLA Basic Schwarz"));
    assert.ok(html.includes("1 Filament noch ohne Spule."));
  });
});
