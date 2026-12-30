// Liest eine noch nicht geslicte Datei (STL oder 3MF-Projekt), um den Verbrauch zu schaetzen. Alles passiert im Browser,
// die Datei wird nie hochgeladen.

import { createMeter } from "./meshMeter.js";
import { DEFAULT_SETTINGS, parseProjectSettings, parseSlicerConfig, type ModelFilament } from "./modelSettings.js";
import { read3mfGeometry, type ModelPlate } from "./read3mfModel.js";
import { PrintFileError } from "./readPrintFile.js";
import { readStl } from "./stlReader.js";
import { openZip } from "./zipReader.js";

export interface ModelFile {
  source: "stl" | "3mf";
  plates: ModelPlate[];
  // Leer bei STL und bei 3MF ohne Slicer-Angaben - dann waehlt der Nutzer das Material
  filaments: ModelFilament[];
  painted: boolean;
  supports: boolean;
}

const MAX_STL_BYTES = 200_000_000;
const MAX_CONFIG_BYTES = 10_000_000;

async function readStlModel(file: File): Promise<ModelFile> {
  if (file.size > MAX_STL_BYTES) {
    throw new PrintFileError("unreadable");
  }
  const meter = createMeter();
  if (readStl(await file.arrayBuffer(), meter) === 0) {
    throw new PrintFileError("unreadable");
  }
  const measure = meter.result();
  // Nicht-Zahlen in der Datei ziehen sich bis ins Volumen durch
  if (!Number.isFinite(measure.volumeMm3) || measure.volumeMm3 <= 0) {
    throw new PrintFileError("unreadable");
  }
  const parts = [{ slot: 1, measure, settings: DEFAULT_SETTINGS }];
  return { source: "stl", plates: [{ number: 1, parts }], filaments: [], painted: false, supports: false };
}

async function read3mfModel(file: File): Promise<ModelFile> {
  const zip = await openZip(file);
  const project = parseProjectSettings(await zip.readText("Metadata/project_settings.config", MAX_CONFIG_BYTES));
  const config = parseSlicerConfig(await zip.readText("Metadata/model_settings.config", MAX_CONFIG_BYTES));
  const geometry = await read3mfGeometry(zip, config, project.settings);
  if (geometry.plates.length === 0) {
    throw new PrintFileError("unreadable");
  }
  return { source: "3mf", ...geometry, filaments: project.filaments, supports: project.supports };
}

export async function readModelFile(file: File): Promise<ModelFile> {
  try {
    return await (file.name.toLowerCase().endsWith(".stl") ? readStlModel(file) : read3mfModel(file));
  } catch (error) {
    throw error instanceof PrintFileError ? error : new PrintFileError("unreadable");
  }
}
