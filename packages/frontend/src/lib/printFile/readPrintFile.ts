// Liest aus einer geslicten Druckdatei, welches Filament wie viel gebraucht wird - aus der ".gcode.3mf" von Bambu Studio und
// OrcaSlicer oder aus reinem G-Code. Alles passiert im Browser, die Datei wird nie hochgeladen.

import { z } from "zod";
import { normalizeHexColor } from "@filapilot/shared";
import { openZip, type ZipArchive } from "./zipReader.js";

export interface FileFilament {
  // Nummer des Filaments im Slicer (ab 1)
  slot: number;
  type: string | null;
  // Name des Filament-Profils ohne Drucker-Zusatz, z.B. "Bambu PETG Basic"
  name: string | null;
  colorHex: string | null;
  grams: number;
}

export interface FilePlate {
  number: number;
  filaments: FileFilament[];
}

export interface PrintFile {
  plates: FilePlate[];
}

export type PrintFileProblem = "unreadable" | "notSliced" | "noWeights";

export class PrintFileError extends Error {
  constructor(readonly reason: PrintFileProblem) {
    super(reason);
  }
}

const MAX_SLICE_INFO_BYTES = 5_000_000;
const MAX_SETTINGS_BYTES = 10_000_000;
// G-Code wird sehr gross; die Angaben stehen ganz am Anfang oder ganz am Ende
const GCODE_PART_BYTES = 512 * 1024;

const settingsSchema = z.object({ filament_settings_id: z.array(z.string()).optional() });

const profileName = (value: string | undefined): string | null => value?.split("@")[0]?.trim() || null;

const positive = (value: string | undefined): number | null => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

function attributes(text: string): Map<string, string> {
  return new Map(Array.from(text.matchAll(/([a-z_]{1,40})="([^"]*)"/g), (match) => [match[1] ?? "", match[2] ?? ""]));
}

function parsePlate(body: string, names: readonly string[], fallbackNumber: number): FilePlate {
  const plate: FilePlate = { number: fallbackNumber, filaments: [] };
  for (const [, tag, text = ""] of body.matchAll(/<(metadata|filament) ([^<>]*)>/g)) {
    const values = attributes(text);
    if (tag === "metadata") {
      if (values.get("key") === "index") {
        plate.number = positive(values.get("value")) ?? fallbackNumber;
      }
      continue;
    }
    const slot = positive(values.get("id"));
    const grams = positive(values.get("used_g"));
    if (slot !== null && grams !== null) {
      plate.filaments.push({
        slot,
        type: values.get("type") || null,
        name: profileName(names[slot - 1]),
        colorHex: normalizeHexColor(values.get("color")),
        grams
      });
    }
  }
  return plate;
}

function parseSliceInfo(xml: string, names: readonly string[]): FilePlate[] {
  return Array.from(xml.matchAll(/<plate>([\s\S]*?)<\/plate>/g), (match, index) => parsePlate(match[1] ?? "", names, index + 1)).filter(
    (plate) => plate.filaments.length > 0
  );
}

// Die Profilnamen sind nur eine Zugabe - fehlen oder passen sie nicht, geht es ohne
async function readProfileNames(zip: ZipArchive): Promise<string[]> {
  try {
    const text = await zip.readText("Metadata/project_settings.config", MAX_SETTINGS_BYTES);
    const parsed = settingsSchema.safeParse(JSON.parse(text ?? "{}"));
    return parsed.success ? (parsed.data.filament_settings_id ?? []) : [];
  } catch {
    return [];
  }
}

async function read3mf(file: Blob): Promise<FilePlate[]> {
  let zip: ZipArchive;
  let sliceInfo: string | null;
  try {
    zip = await openZip(file);
    sliceInfo = await zip.readText("Metadata/slice_info.config", MAX_SLICE_INFO_BYTES);
  } catch {
    throw new PrintFileError("unreadable");
  }
  const plates = sliceInfo === null ? [] : parseSliceInfo(sliceInfo, await readProfileNames(zip));
  if (plates.length === 0) {
    throw new PrintFileError("notSliced");
  }
  return plates;
}

const list = (value: string | undefined, separator: string): string[] =>
  value ? value.split(separator).map((entry) => entry.trim().replace(/^"|"$/g, "")) : [];

const line = (text: string, pattern: RegExp): string | undefined => pattern.exec(text)?.[1]?.trim();

// Gramm je Filament. OrcaSlicer/PrusaSlicer nennen einen Wert je Filament-Nummer (auch 0), Bambu Studio nur die benutzten -
// deren Nummern stehen dann in der Zeile "; filament: 1,3".
function gcodeWeights(text: string, filamentCount: number): { slot: number; grams: number; known: boolean }[] {
  const perSlot = line(text, /^; filament used \[g\] = ([^\r\n]+)/m);
  const summary = perSlot ?? line(text, /^; total filament weight \[g\] : ([^\r\n]+)/m) ?? line(text, /^; total filament used \[g\] = ([^\r\n]+)/m);
  const weights = list(summary, ",").map(Number);
  const used = list(line(text, /^; filament: ([\d, ]+)/m), ",").map(Number);
  const aligned = perSlot !== undefined || filamentCount <= 1 || weights.length === filamentCount;
  return weights.map((grams, index) => {
    if (perSlot === undefined && used.length === weights.length) {
      return { slot: used[index] ?? index + 1, grams, known: true };
    }
    return { slot: index + 1, grams, known: aligned };
  });
}

async function readGcode(file: Blob): Promise<FilePlate[]> {
  const text =
    file.size <= 2 * GCODE_PART_BYTES
      ? await file.text()
      : `${await file.slice(0, GCODE_PART_BYTES).text()}\n${await file.slice(file.size - GCODE_PART_BYTES).text()}`;
  const config = new Map(Array.from(text.matchAll(/^; (filament_[a-z_]+) = ([^\r\n]*)/gm), (match) => [match[1] ?? "", match[2] ?? ""]));
  const types = list(config.get("filament_type"), ";");
  const colors = list(config.get("filament_colour"), ";");
  const names = list(config.get("filament_settings_id"), ";");
  const filaments = gcodeWeights(text, types.length)
    .filter((entry) => Number.isFinite(entry.grams) && entry.grams > 0)
    .map(({ slot, grams, known }) => ({
      slot,
      type: known ? (types[slot - 1] ?? null) : null,
      name: known ? profileName(names[slot - 1]) : null,
      colorHex: known ? normalizeHexColor(colors[slot - 1]) : null,
      grams
    }));
  if (filaments.length === 0) {
    throw new PrintFileError("noWeights");
  }
  return [{ number: 1, filaments }];
}

export async function readPrintFile(file: File): Promise<PrintFile> {
  const isArchive = file.name.toLowerCase().endsWith(".3mf") || (await file.slice(0, 2).text()) === "PK";
  return { plates: isArchive ? await read3mf(file) : await readGcode(file) };
}
