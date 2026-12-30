import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PrintFileError, readPrintFile } from "../../src/lib/printFile/readPrintFile.js";
import { buildZip } from "../helpers/zip.js";

const SLICE_INFO = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header><header_item key="X-BBL-Client-Type" value="slicer"/></header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="5000"/>
    <object identify_id="1" name="Halter" skipped="false" />
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#FFFFFF" used_m="8.42" used_g="25.40" />
    <filament id="3" type="PETG" color="#00AE42FF" used_m="1.00" used_g="3.10" />
  </plate>
  <plate>
    <metadata key="index" value="2"/>
    <filament id="1" type="PLA" color="#FFFFFF" used_m="2.00" used_g="6.00" />
  </plate>
</config>`;

const PROJECT_SETTINGS = JSON.stringify({
  filament_settings_id: ["Bambu PLA Basic @BBL X1C", "Bambu PLA Matte @BBL X1C", "Generic PETG @BBL X1C"]
});

const slicedEntries = [
  { name: "Metadata/slice_info.config", content: SLICE_INFO },
  { name: "Metadata/project_settings.config", content: PROJECT_SETTINGS }
];

const named = (parts: BlobPart[], name: string): File => new File(parts, name);
const rejectsWith = async (file: File, reason: string): Promise<void> => {
  await assert.rejects(readPrintFile(file), (error: unknown) => error instanceof PrintFileError && error.reason === reason);
};

describe("Geslicte 3MF-Datei lesen", () => {
  const expected = [
    {
      number: 1,
      filaments: [
        { slot: 1, type: "PLA", name: "Bambu PLA Basic", colorHex: "#FFFFFF", grams: 25.4 },
        { slot: 3, type: "PETG", name: "Generic PETG", colorHex: "#00AE42", grams: 3.1 }
      ]
    },
    { number: 2, filaments: [{ slot: 1, type: "PLA", name: "Bambu PLA Basic", colorHex: "#FFFFFF", grams: 6 }] }
  ];

  it("liest je Platte Material, Farbe, Profilname und Gramm (komprimiert)", async () => {
    assert.deepEqual(await readPrintFile(named([buildZip(slicedEntries)], "halter.gcode.3mf")), { plates: expected });
  });

  it("liest auch unkomprimierte und ZIP64-Archive", async () => {
    for (const options of [{ stored: true }, { zip64: true }]) {
      assert.deepEqual(await readPrintFile(named([buildZip(slicedEntries, options)], "halter.3mf")), { plates: expected });
    }
  });

  it("kommt ohne Projekteinstellungen aus (dann ohne Profilname)", async () => {
    const result = await readPrintFile(named([buildZip(slicedEntries.slice(0, 1))], "halter.gcode.3mf"));
    assert.equal(result.plates[0]?.filaments[0]?.name, null);
    assert.equal(result.plates[0]?.filaments[0]?.grams, 25.4);
  });

  it("sagt bei einer nicht geslicten Projektdatei, dass Mengen fehlen", async () => {
    const project = buildZip([{ name: "Metadata/project_settings.config", content: PROJECT_SETTINGS }]);
    await rejectsWith(named([project], "projekt.3mf"), "notSliced");
    const empty = buildZip([{ name: "Metadata/slice_info.config", content: "<config><header/></config>" }]);
    await rejectsWith(named([empty], "leer.3mf"), "notSliced");
  });

  it("lehnt kaputte Dateien ab, statt abzustuerzen", async () => {
    await rejectsWith(named(["das ist kein Archiv"], "kaputt.3mf"), "unreadable");
    const bytes = new Uint8Array(await new Blob([buildZip(slicedEntries)]).arrayBuffer());
    await rejectsWith(named([bytes.slice(0, 40), bytes.slice(-22)], "abgeschnitten.3mf"), "unreadable");
  });

  it("entpackt nichts Uebergrosses (Zip-Bombe)", async () => {
    const huge = buildZip([{ name: "Metadata/slice_info.config", content: " ".repeat(6_000_000) }]);
    await rejectsWith(named([huge], "bombe.3mf"), "unreadable");
    // Auch wenn das Inhaltsverzeichnis eine kleine Groesse vorgibt, wird beim Entpacken abgebrochen
    const lying = buildZip([{ name: "Metadata/slice_info.config", content: " ".repeat(6_000_000), claimedSize: 100 }]);
    await rejectsWith(named([lying], "bombe.3mf"), "unreadable");
  });
});

describe("G-Code-Datei lesen", () => {
  const config = `; CONFIG_BLOCK_START
; filament_colour = #FFFFFF;#000000;#FF0000
; filament_type = PLA;PLA;PETG
; filament_settings_id = "Bambu PLA Basic @BBL X1C";"Bambu PLA Matte @BBL X1C";"Generic PETG"
; CONFIG_BLOCK_END
`;
  const read = async (text: string) => (await readPrintFile(named([text], "teil.gcode"))).plates;

  it("liest die Gramm je Filament von OrcaSlicer/PrusaSlicer und laesst unbenutzte weg", async () => {
    const plates = await read(`G28\nG1 X1\n; filament used [g] = 12.50, 0.00, 4.20\n; total filament used [g] = 16.70\n${config}`);
    assert.deepEqual(plates, [
      {
        number: 1,
        filaments: [
          { slot: 1, type: "PLA", name: "Bambu PLA Basic", colorHex: "#FFFFFF", grams: 12.5 },
          { slot: 3, type: "PETG", name: "Generic PETG", colorHex: "#FF0000", grams: 4.2 }
        ]
      }
    ]);
  });

  it("ordnet bei Bambu Studio die Gramm ueber die Liste der benutzten Filamente zu", async () => {
    const plates = await read(`; HEADER_BLOCK_START\n; total filament weight [g] : 3.71,0.52\n; filament: 2,3\n; HEADER_BLOCK_END\n${config}`);
    assert.deepEqual(plates[0]?.filaments.map((entry) => [entry.slot, entry.type, entry.grams]), [[2, "PLA", 3.71], [3, "PETG", 0.52]]);
  });

  it("raet keine Farbe, wenn sich die Zuordnung nicht erkennen laesst", async () => {
    const plates = await read(`; total filament weight [g] : 3.71,0.52\n${config}`);
    assert.deepEqual(plates[0]?.filaments, [
      { slot: 1, type: null, name: null, colorHex: null, grams: 3.71 },
      { slot: 2, type: null, name: null, colorHex: null, grams: 0.52 }
    ]);
  });

  it("findet die Angaben am Ende einer grossen Datei", async () => {
    const body = "G1 X10 Y10 E0.5\n".repeat(100_000);
    const plates = await read(`G28\n${body}; filament used [g] = 7.00\n; filament_type = ABS\n`);
    assert.deepEqual(plates[0]?.filaments, [{ slot: 1, type: "ABS", name: null, colorHex: null, grams: 7 }]);
  });

  it("sagt, wenn keine Grammangabe in der Datei steht", async () => {
    await rejectsWith(named([";Filament used: 1.234m\nG28\n"], "cura.gcode"), "noWeights");
  });
});
