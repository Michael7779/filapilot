// Entscheidet, ob eine Datei die Gramm schon nennt (geslict) oder ob aus dem Modell geschaetzt werden muss.

import { readModelFile, type ModelFile } from "./readModelFile.js";
import { PrintFileError, readPrintFile, type PrintFile } from "./readPrintFile.js";

export type LoadedFile = { kind: "sliced"; print: PrintFile } | { kind: "model"; model: ModelFile };

export async function loadFile(file: File): Promise<LoadedFile> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".stl")) {
    return { kind: "model", model: await readModelFile(file) };
  }
  try {
    return { kind: "sliced", print: await readPrintFile(file) };
  } catch (error) {
    // Eine normale 3MF ist ein Projekt ohne Mengen; in einer ".gcode.3mf" steckt dagegen kein Modell
    const project = name.endsWith(".3mf") && !name.endsWith(".gcode.3mf");
    if (project && error instanceof PrintFileError && error.reason === "notSliced") {
      return { kind: "model", model: await readModelFile(file) };
    }
    throw error;
  }
}
