import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { PrintFileCheckModal } from "../../src/components/printFile/PrintFileCheckModal.js";
import { ModelEstimate } from "../../src/components/printFile/ModelEstimate.js";
import { PrintFileResult } from "../../src/components/printFile/PrintFileResult.js";
import { loadFile } from "../../src/lib/printFile/loadFile.js";
import { readModelFile } from "../../src/lib/printFile/readModelFile.js";
import { binaryStl, boxTriangles, tableTriangles, type Triangle } from "../helpers/mesh.js";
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
    assert.match(html, /<input[^>]*type="file"[^>]*accept="\.3mf,\.stl,\.gcode,\.gco,\.g"/);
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

describe("Druckdatei pruefen: Schaetzung", () => {
  const stlFile = (triangles: Triangle[]): File => new File([binaryStl(triangles)], "teil.stl");
  const renderModel = async (spools: SpoolWithRelations[], triangles = boxTriangles(100, 100, 50)): Promise<string> => {
    const model = await readModelFile(stlFile(triangles));
    return renderToStaticMarkup(<ModelEstimate model={model} plate={null} spools={spools} isAll={false} />);
  };

  it("erkennt an der Datei, ob sie Gramm nennt oder geschaetzt werden muss", async () => {
    assert.equal((await loadFile(stlFile(boxTriangles(10, 10, 10)))).kind, "model");
    const gcode = new File(["; filament used [g] = 12.5\n; filament_type = PLA\n"], "teil.gcode");
    assert.equal((await loadFile(gcode)).kind, "sliced");
  });

  it("fragt bei STL nach Material, Waenden und Fuellung, sortiert", async () => {
    const html = await renderModel([spool("1"), spool("2", { materialName: "PLA Basic" })]);
    const selects = [...html.matchAll(/<select[^>]*>(.*?)<\/select>/g)].map((match) =>
      [...(match[1] ?? "").matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map((option) => option[1])
    );
    assert.deepEqual(selects[0], ["PETG", "PLA"]);
    assert.deepEqual(selects[1], ["2", "3", "4", "6"]);
    assert.deepEqual(selects[2]?.slice(0, 3), ["5 %", "10 %", "15 %"]);
    assert.match(html, /<option value="PLA" selected="">/);
  });

  it("sagt nur die drei groben Stufen und nennt keine Grammzahl fuer den Druck", async () => {
    // Klotz 100 x 100 x 50: etwa 130 g
    const clear = await renderModel([spool("1", { materialName: "PLA Basic", remainingWeightG: 900 })]);
    assert.ok(clear.includes("Reicht deutlich (Schätzung)."));
    assert.ok(clear.includes("Laut Schätzung reicht alles deutlich."));
    assert.ok(!/(?<![\d.,])1[23]\d(,\d)? g/.test(clear));
    const tight = await renderModel([spool("1", { materialName: "PLA Basic", remainingWeightG: 140 })]);
    assert.ok(tight.includes("Knapp – bitte slicen, um es genau zu wissen."));
    const short = await renderModel([spool("1", { materialName: "PLA Basic", remainingWeightG: 40 })]);
    assert.ok(short.includes("Reicht nicht (Schätzung)."));
    assert.ok(short.includes("grobe Schätzung"));
  });

  it("schlaegt die Spule vor, die deutlich reicht, nicht die nur knapp ausreichende", async () => {
    const html = await renderModel([
      spool("knapp", { materialName: "PLA Basic", colorName: "Weiß", remainingWeightG: 140 }),
      spool("voll", { materialName: "PLA Basic", colorName: "Rot", remainingWeightG: 900 })
    ]);
    assert.match(html, /<option value="voll" selected="">/);
    assert.ok(html.includes("Reicht deutlich (Schätzung)."));
  });

  it("warnt bei Ueberhaengen", async () => {
    assert.ok((await renderModel([spool("1")], tableTriangles())).includes("Das Modell hat Überhänge"));
    assert.ok(!(await renderModel([spool("1")])).includes("Das Modell hat Überhänge"));
  });
});
