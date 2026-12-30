import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readModelFile } from "../../src/lib/printFile/readModelFile.js";
import { PrintFileError } from "../../src/lib/printFile/readPrintFile.js";
import { asciiStl, binaryStl, boxTriangles, meshObject, tableTriangles } from "../helpers/mesh.js";
import { buildZip, type ZipFixtureEntry } from "../helpers/zip.js";

const stlFile = (content: string | Uint8Array<ArrayBuffer>): File => new File([content], "teil.STL");
const projectFile = (entries: ZipFixtureEntry[]): File => new File([buildZip(entries)], "projekt.3mf");

const near = (actual: number, expected: number, message?: string): void =>
  assert.ok(Math.abs(actual - expected) < 0.01, message ?? `${actual} statt ${expected}`);

// Aufbau wie von Bambu Studio 2.9 gespeichert: Netze in eigenen Dateien, Lage je Komponente und je Eintrag auf der Platte
const MAIN_MODEL = `<?xml version="1.0"?>
<model unit="millimeter" xmlns:p="x">
 <resources>
  <object id="2" type="model"><components>
    <component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
    <component p:path="/3D/Objects/object_1.model" objectid="7" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
    <component p:path="/3D/Objects/object_1.model" objectid="8" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>
  </components></object>
  <object id="4" type="model"><components>
    <component p:path="/3D/Objects/object_2.model" objectid="3" transform="2 0 0 0 2 0 0 0 2 0 0 0"/>
  </components></object>
 </resources>
 <build>
  <item objectid="2" transform="1 0 0 0 1 0 0 0 1 80 90 0" printable="1"/>
  <item objectid="4" transform="0 1 0 -1 0 0 0 0 1 120 90 0" printable="1"/>
  <item objectid="4" transform="1 0 0 0 1 0 0 0 1 150 90 0" printable="0"/>
 </build>
</model>`;

const MODEL_SETTINGS = `<?xml version="1.0"?>
<config>
  <object id="2">
    <metadata key="name" value="Halter"/>
    <metadata key="extruder" value="1"/>
    <metadata key="wall_loops" value="4"/>
    <part id="1" subtype="normal_part"><metadata key="name" value="a"/></part>
    <part id="7" subtype="modifier_part"><metadata key="name" value="b"/></part>
    <part id="8" subtype="normal_part"><metadata key="extruder" value="2"/><metadata key="sparse_infill_density" value="100%"/></part>
  </object>
  <object id="4">
    <metadata key="extruder" value="2"/>
    <part id="3" subtype="normal_part"><metadata key="name" value="c"/></part>
  </object>
  <plate>
    <metadata key="plater_id" value="1"/>
    <model_instance><metadata key="object_id" value="2"/><metadata key="instance_id" value="0"/></model_instance>
  </plate>
  <plate>
    <metadata key="plater_id" value="2"/>
    <model_instance><metadata key="object_id" value="4"/><metadata key="instance_id" value="0"/></model_instance>
    <model_instance><metadata key="object_id" value="4"/><metadata key="instance_id" value="1"/></model_instance>
  </plate>
</config>`;

const SETTINGS = JSON.stringify({
  filament_settings_id: ["Bambu PETG Basic @BBL X1C", "Bambu PLA Matte @BBL X1C"],
  filament_type: ["PETG", "PLA"],
  filament_colour: ["#000000", "#FFFFFF"],
  filament_density: ["1.25", "1.32"],
  wall_loops: "3",
  inner_wall_line_width: "0.45",
  outer_wall_line_width: "0.42",
  sparse_infill_density: "20%",
  layer_height: "0.2",
  top_shell_layers: "5",
  top_shell_thickness: "1",
  bottom_shell_layers: "3",
  bottom_shell_thickness: "0",
  enable_support: "1"
});

const objects = (content: string): string => `<?xml version="1.0"?><model unit="millimeter"><resources>${content}</resources></model>`;

const projectEntries = (paint?: string): ZipFixtureEntry[] => [
  { name: "3D/3dmodel.model", content: MAIN_MODEL },
  {
    name: "3D/Objects/object_1.model",
    content: objects(meshObject(1, boxTriangles(10, 10, 10), paint) + meshObject(7, boxTriangles(50, 50, 50)) + meshObject(8, boxTriangles(5, 5, 5)))
  },
  { name: "3D/Objects/object_2.model", content: objects(meshObject(3, boxTriangles(10, 10, 10))) },
  { name: "Metadata/model_settings.config", content: MODEL_SETTINGS },
  { name: "Metadata/project_settings.config", content: SETTINGS },
  { name: "Metadata/slice_info.config", content: "<config><header/></config>" }
];

describe("Ungeslicte Datei lesen: STL", () => {
  for (const [kind, content] of [
    ["Text", asciiStl(boxTriangles(30, 30, 30))],
    ["binaer", binaryStl(boxTriangles(30, 30, 30))]
  ] as const) {
    it(`misst Volumen und Flaechen (${kind})`, async () => {
      const model = await readModelFile(stlFile(content));
      assert.equal(model.source, "stl");
      assert.deepEqual(model.filaments, []);
      const measure = model.plates[0]?.parts[0]?.measure;
      assert.ok(measure);
      near(measure.volumeMm3, 27_000);
      near(measure.sideAreaMm2, 3600);
      near(measure.upAreaMm2, 900);
      near(measure.downAreaMm2, 900);
      near(measure.overhangAreaMm2, 0);
    });
  }

  it("erkennt frei haengende Flaechen", async () => {
    const model = await readModelFile(stlFile(binaryStl(tableTriangles())));
    near(model.plates[0]?.parts[0]?.measure.overhangAreaMm2 ?? 0, 3600);
  });

  it("lehnt Unlesbares ab", async () => {
    for (const content of ["", "solid leer\nendsolid leer\n", "kein Modell", "solid x\nvertex a b c\nvertex 1 2 3\nvertex 4 5 6\n"]) {
      await assert.rejects(readModelFile(stlFile(content)), PrintFileError);
    }
  });
});

describe("Ungeslicte Datei lesen: 3MF-Projekt", () => {
  it("liest Filamente mit Farbe und Dichte", async () => {
    const model = await readModelFile(projectFile(projectEntries()));
    assert.equal(model.source, "3mf");
    assert.equal(model.supports, true);
    assert.equal(model.painted, false);
    assert.deepEqual(model.filaments, [
      { slot: 1, type: "PETG", name: "Bambu PETG Basic", colorHex: "#000000", density: 1.25 },
      { slot: 2, type: "PLA", name: "Bambu PLA Matte", colorHex: "#FFFFFF", density: 1.32 }
    ]);
  });

  it("zaehlt nur druckbare Teile je Platte, mit Filament, Lage und eigenen Einstellungen", async () => {
    const { plates } = await readModelFile(projectFile(projectEntries()));
    assert.deepEqual(
      plates.map((plate) => plate.number),
      [1, 2]
    );
    const [first, second] = plates;
    // Aenderungs-Teil (7) zaehlt nicht
    assert.deepEqual(
      first?.parts.map((part) => [part.slot, Math.round(part.measure.volumeMm3), part.settings.walls, part.settings.infill]),
      [
        [1, 1000, 4, 0.2],
        [2, 125, 4, 1]
      ]
    );
    // Vergroessert auf das Doppelte; der nicht druckbare Eintrag fehlt
    assert.deepEqual(
      second?.parts.map((part) => [part.slot, Math.round(part.measure.volumeMm3), part.settings.walls]),
      [[2, 8000, 3]]
    );
    assert.equal(first?.parts[0]?.settings.topMm, 1);
    near(first?.parts[0]?.settings.bottomMm ?? 0, 0.6);
  });

  it("merkt sich bemalte Flaechen", async () => {
    assert.equal((await readModelFile(projectFile(projectEntries("8")))).painted, true);
  });

  it("liest auch eine schlichte 3MF ohne Bambu-Angaben", async () => {
    const content = `<model unit="centimeter"><resources>${meshObject(1, boxTriangles(1, 1, 1))}</resources><build><item objectid="1"/></build></model>`;
    const model = await readModelFile(projectFile([{ name: "3D/3dmodel.model", content }]));
    assert.deepEqual(model.filaments, []);
    near(model.plates[0]?.parts[0]?.measure.volumeMm3 ?? 0, 1000);
  });

  it("lehnt fehlende oder sich selbst enthaltende Modelle ab", async () => {
    const loop = `<model><resources><object id="1"><components><component objectid="1"/><component objectid="1"/></components></object></resources><build><item objectid="1"/></build></model>`;
    for (const entries of [[{ name: "anderes.txt", content: "x" }], [{ name: "3D/3dmodel.model", content: loop }]]) {
      await assert.rejects(readModelFile(projectFile(entries)), PrintFileError);
    }
  });
});
