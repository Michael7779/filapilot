// Druck-Einstellungen aus einem Bambu-/Orca-Projekt: fuer die ganze Datei ("project_settings.config") und je Objekt oder Teil
// ("model_settings.config"), dort auch Filament-Nummer und Platte.

import { z } from "zod";
import { normalizeHexColor } from "@filapilot/shared";

export interface PrintSettings {
  walls: number;
  lineWidthMm: number;
  // Anteil 0..1
  infill: number;
  topMm: number;
  bottomMm: number;
}

// Standardprofil 0,20 mm von Bambu Studio
export const DEFAULT_SETTINGS: PrintSettings = { walls: 2, lineWidthMm: 0.43, infill: 0.15, topMm: 1, bottomMm: 0.6 };

export interface ModelFilament {
  // Nummer des Filaments im Slicer (ab 1)
  slot: number;
  type: string | null;
  name: string | null;
  colorHex: string | null;
  density: number | null;
}

export interface ProjectSettings {
  settings: PrintSettings;
  filaments: ModelFilament[];
  supports: boolean;
}

const strings = z.array(z.string()).optional().catch(undefined);
const text = z.string().optional().catch(undefined);
const projectSchema = z.object({
  filament_settings_id: strings,
  filament_type: strings,
  filament_colour: strings,
  filament_density: strings,
  wall_loops: text,
  inner_wall_line_width: text,
  outer_wall_line_width: text,
  sparse_infill_density: text,
  layer_height: text,
  top_shell_layers: text,
  top_shell_thickness: text,
  bottom_shell_layers: text,
  bottom_shell_thickness: text,
  enable_support: text
});

// "15%" -> 15, leer oder Unsinn -> Ersatzwert
function number(value: string | undefined, fallback: number): number {
  const parsed = Number.parseFloat(value ?? "");
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function parseProjectSettings(json: string | null): ProjectSettings {
  let raw: unknown = {};
  try {
    raw = JSON.parse(json ?? "{}");
  } catch {
    // ohne lesbare Einstellungen gilt das Standardprofil
  }
  const data = projectSchema.safeParse(raw).data ?? {};
  const layer = number(data.layer_height, 0.2);
  const shell = (layers: string | undefined, thickness: string | undefined, fallback: number): number =>
    layers === undefined ? fallback : Math.max(number(layers, 0) * layer, number(thickness, 0));
  const inner = number(data.inner_wall_line_width, DEFAULT_SETTINGS.lineWidthMm);
  const outer = number(data.outer_wall_line_width, inner);
  return {
    settings: {
      walls: number(data.wall_loops, DEFAULT_SETTINGS.walls),
      lineWidthMm: (inner + outer) / 2 || DEFAULT_SETTINGS.lineWidthMm,
      infill: Math.min(1, number(data.sparse_infill_density, DEFAULT_SETTINGS.infill * 100) / 100),
      topMm: shell(data.top_shell_layers, data.top_shell_thickness, DEFAULT_SETTINGS.topMm),
      bottomMm: shell(data.bottom_shell_layers, data.bottom_shell_thickness, DEFAULT_SETTINGS.bottomMm)
    },
    filaments: (data.filament_type ?? []).map((type, index) => ({
      slot: index + 1,
      type: type || null,
      name: data.filament_settings_id?.[index]?.split("@")[0]?.trim() || null,
      colorHex: normalizeHexColor(data.filament_colour?.[index]),
      density: number(data.filament_density?.[index], 0) || null
    })),
    supports: data.enable_support === "1"
  };
}

export interface PartConfig {
  extruder?: number;
  walls?: number;
  infill?: number;
}

export interface ObjectConfig extends PartConfig {
  // Teil-Nummer -> Einstellungen; printed=false fuer Aenderungs-, Stuetzblocker- und Abzugsteile
  parts: Map<string, PartConfig & { printed: boolean }>;
}

export interface SlicerConfig {
  objects: Map<string, ObjectConfig>;
  // Objekt-Nummern je Platte, ein Eintrag je Exemplar
  plates: { number: number; objectIds: string[] }[];
}

function metadata(body: string): Map<string, string> {
  return new Map(Array.from(body.matchAll(/<metadata key="([a-z_]{1,40})" value="([^"]*)"/g), (match) => [match[1] ?? "", match[2] ?? ""]));
}

function partConfig(values: Map<string, string>): PartConfig {
  const config: PartConfig = {};
  const extruder = number(values.get("extruder"), 0);
  if (extruder > 0) {
    config.extruder = extruder;
  }
  if (values.has("wall_loops")) {
    config.walls = number(values.get("wall_loops"), DEFAULT_SETTINGS.walls);
  }
  if (values.has("sparse_infill_density")) {
    config.infill = Math.min(1, number(values.get("sparse_infill_density"), 0) / 100);
  }
  return config;
}

function objectConfig(body: string): ObjectConfig {
  const parts = new Map(
    Array.from(body.matchAll(/<part ([^<>]*)>([\s\S]*?)<\/part>/g), (match) => {
      const head = match[1] ?? "";
      const subtype = /subtype="([a-z_]{1,40})"/.exec(head)?.[1] ?? "normal_part";
      const id = /\bid="(\d{1,9})"/.exec(head)?.[1] ?? "";
      return [id, { ...partConfig(metadata(match[2] ?? "")), printed: subtype === "normal_part" }] as const;
    })
  );
  // Die Angaben des Objekts stehen vor seinem ersten Teil
  return { ...partConfig(metadata(body.split("<part ")[0] ?? "")), parts };
}

export function parseSlicerConfig(xml: string | null): SlicerConfig {
  const content = xml ?? "";
  const objects = new Map(
    Array.from(content.matchAll(/<object id="(\d{1,9})">([\s\S]*?)<\/object>/g), (match) => [match[1] ?? "", objectConfig(match[2] ?? "")])
  );
  const plates = Array.from(content.matchAll(/<plate>([\s\S]*?)<\/plate>/g), (match, index) => {
    const body = match[1] ?? "";
    const id = number(metadata(body).get("plater_id"), index + 1);
    const objectIds = Array.from(body.matchAll(/<metadata key="object_id" value="(\d{1,9})"/g), (entry) => entry[1] ?? "");
    return { number: id, objectIds };
  });
  return { objects, plates: plates.filter((plate) => plate.objectIds.length > 0) };
}
