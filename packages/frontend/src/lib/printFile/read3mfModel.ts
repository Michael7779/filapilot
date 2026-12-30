// Liest die Netze eines 3MF-Projekts: Objekte, ihre Teile (auch in eigenen Unterdateien) und ihre Lage auf den Platten.
// Die Datei ist fremder Inhalt - Verschachtelung, Gesamtgroesse und Anzahl der Dreiecke sind begrenzt.

import { createMeter, type Meter, type MeshMeasure, type Point } from "./meshMeter.js";
import type { ObjectConfig, PrintSettings, SlicerConfig } from "./modelSettings.js";
import type { ZipArchive } from "./zipReader.js";

export interface ModelPart {
  slot: number;
  measure: MeshMeasure;
  settings: PrintSettings;
}

export interface ModelPlate {
  number: number;
  parts: ModelPart[];
}

export interface ModelGeometry {
  plates: ModelPlate[];
  painted: boolean;
}

// 12 Zahlen wie in der 3MF-Angabe: drei Spalten je Achse, dann die Verschiebung
type Matrix = readonly number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

interface Reference {
  objectId: string;
  path: string | null;
  matrix: Matrix;
}

interface ModelObject {
  mesh: string | null;
  components: Reference[];
}

interface ModelDocument {
  objects: Map<string, ModelObject>;
  items: (Reference & { printable: boolean })[];
  scale: number;
}

const MAIN_MODEL = "3D/3dmodel.model";
const MAX_MODEL_BYTES = 200_000_000;
const MAX_TOTAL_BYTES = 400_000_000;
const MAX_DEPTH = 5;
const MAX_TRIANGLES = 6_000_000;
const UNITS: Record<string, number> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };

const fail = (): never => {
  throw new Error("3mf");
};

const attributes = (tag: string): Map<string, string> =>
  new Map(Array.from(tag.matchAll(/([a-z0-9_:]{1,40})="([^"]*)"/gi), (match) => [match[1] ?? "", match[2] ?? ""]));

function matrixOf(value: string | undefined): Matrix {
  const numbers = value?.trim().split(/\s+/).map(Number) ?? [];
  return numbers.length === 12 && numbers.every(Number.isFinite) ? numbers : IDENTITY;
}

const reference = (values: ReadonlyMap<string, string>): Reference => ({
  objectId: values.get("objectid") ?? "",
  path: values.get("p:path")?.replace(/^\//, "") ?? null,
  matrix: matrixOf(values.get("transform"))
});

function parseDocument(xml: string): ModelDocument {
  const objects = new Map<string, ModelObject>();
  for (const [, head = "", body = ""] of xml.matchAll(/<object ([^<>]*)>([\s\S]*?)<\/object>/g)) {
    objects.set(attributes(head).get("id") ?? "", {
      mesh: body.includes("<mesh") ? body : null,
      components: Array.from(body.matchAll(/<component ([^<>]*)>/g), (match) => reference(attributes(match[1] ?? "")))
    });
  }
  const build = xml.slice(Math.max(0, xml.indexOf("<build")));
  return {
    objects,
    items: Array.from(build.matchAll(/<item ([^<>]*)>/g), (match) => {
      const values = attributes(match[1] ?? "");
      return { ...reference(values), printable: values.get("printable") !== "0" };
    }),
    scale: UNITS[/<model[^<>]*\sunit="([a-z]{1,20})"/.exec(xml)?.[1] ?? "millimeter"] ?? 1
  };
}

const apply = (m: Matrix, [x, y, z]: Point): Point => [
  x * (m[0] ?? 0) + y * (m[3] ?? 0) + z * (m[6] ?? 0) + (m[9] ?? 0),
  x * (m[1] ?? 0) + y * (m[4] ?? 0) + z * (m[7] ?? 0) + (m[10] ?? 0),
  x * (m[2] ?? 0) + y * (m[5] ?? 0) + z * (m[8] ?? 0) + (m[11] ?? 0)
];

const mirrors = (m: Matrix): boolean => {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, i = 0] = m;
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) < 0;
};

interface Walk {
  documents: (path: string) => Promise<ModelDocument>;
  triangles: number;
  painted: boolean;
}

// Alle Lagen nacheinander anwenden, innen zuerst
type Chain = readonly Matrix[];

function measureMesh(walk: Walk, body: string, chain: Chain, scale: number, meter: Meter): void {
  const vertices: Point[] = [];
  for (const [, tag = ""] of body.matchAll(/<vertex ([^<>]*)>/g)) {
    const values = attributes(tag);
    const local: Point = [Number(values.get("x")), Number(values.get("y")), Number(values.get("z"))];
    const placed = chain.reduce<Point>((point, matrix) => apply(matrix, point), local);
    vertices.push([placed[0] * scale, placed[1] * scale, placed[2] * scale]);
  }
  const flipped = chain.filter(mirrors).length % 2 === 1;
  for (const [, tag = ""] of body.matchAll(/<triangle ([^<>]*)>/g)) {
    walk.triangles += 1;
    if (walk.triangles > MAX_TRIANGLES) {
      fail();
    }
    const values = attributes(tag);
    const a = vertices[Number(values.get("v1"))];
    const b = vertices[Number(values.get("v2"))];
    const c = vertices[Number(values.get("v3"))];
    if (a && b && c) {
      meter.add(a, flipped ? c : b, flipped ? b : c);
    }
    walk.painted ||= values.has("paint_color");
  }
}

interface Target {
  path: string;
  objectId: string;
  chain: Chain;
}

async function measureObject(walk: Walk, target: Target, meter: Meter, depth: number): Promise<void> {
  if (depth > MAX_DEPTH) {
    fail();
  }
  const document = await walk.documents(target.path);
  const object = document.objects.get(target.objectId) ?? fail();
  if (object.mesh !== null) {
    measureMesh(walk, object.mesh, target.chain, document.scale, meter);
  }
  for (const component of object.components) {
    const next = { path: component.path ?? target.path, objectId: component.objectId, chain: [component.matrix, ...target.chain] };
    await measureObject(walk, next, meter, depth + 1);
  }
}

// Ein Exemplar auf der Platte in seine druckbaren Teile zerlegen
async function measureItem(
  walk: Walk,
  item: Reference,
  config: ObjectConfig | undefined,
  base: PrintSettings
): Promise<ModelPart[]> {
  const main = await walk.documents(MAIN_MODEL);
  const object = main.objects.get(item.objectId) ?? fail();
  const pieces =
    object.components.length > 0
      ? object.components.map((component) => ({
          config: config?.parts.get(component.objectId),
          target: { path: component.path ?? MAIN_MODEL, objectId: component.objectId, chain: [component.matrix, item.matrix] }
        }))
      : [{ config: undefined, target: { path: MAIN_MODEL, objectId: item.objectId, chain: [item.matrix] } }];
  const parts: ModelPart[] = [];
  for (const piece of pieces) {
    if (piece.config?.printed === false) {
      continue;
    }
    const meter = createMeter();
    await measureObject(walk, piece.target, meter, 1);
    parts.push({
      slot: piece.config?.extruder ?? config?.extruder ?? 1,
      measure: meter.result(),
      settings: {
        ...base,
        walls: piece.config?.walls ?? config?.walls ?? base.walls,
        infill: piece.config?.infill ?? config?.infill ?? base.infill
      }
    });
  }
  return parts;
}

function documentLoader(zip: ZipArchive): (path: string) => Promise<ModelDocument> {
  const loaded = new Map<string, ModelDocument>();
  let total = 0;
  return async (path) => {
    const known = loaded.get(path);
    if (known) {
      return known;
    }
    const xml = (await zip.readText(path, MAX_MODEL_BYTES)) ?? fail();
    total += xml.length;
    if (total > MAX_TOTAL_BYTES) {
      fail();
    }
    const document = parseDocument(xml);
    loaded.set(path, document);
    return document;
  };
}

// Verteilt die Exemplare auf die Platten; ohne Platten-Angabe liegt alles auf Platte 1
function platesOfItems<T extends Reference>(items: readonly T[], config: SlicerConfig): { number: number; items: T[] }[] {
  if (config.plates.length === 0) {
    return [{ number: 1, items: [...items] }];
  }
  const waiting = [...items];
  return config.plates.map((plate) => ({
    number: plate.number,
    items: plate.objectIds.flatMap((id) => {
      const index = waiting.findIndex((item) => item.objectId === id);
      return index === -1 ? [] : waiting.splice(index, 1);
    })
  }));
}

export async function read3mfGeometry(zip: ZipArchive, config: SlicerConfig, base: PrintSettings): Promise<ModelGeometry> {
  const walk: Walk = { documents: documentLoader(zip), triangles: 0, painted: false };
  const main = await walk.documents(MAIN_MODEL);
  const printable = main.items.filter((item) => item.printable);
  const plates: ModelPlate[] = [];
  for (const plate of platesOfItems(printable, config)) {
    const parts: ModelPart[] = [];
    for (const item of plate.items) {
      parts.push(...(await measureItem(walk, item, config.objects.get(item.objectId), base)));
    }
    if (parts.length > 0) {
      plates.push({ number: plate.number, parts });
    }
  }
  return { plates, painted: walk.painted };
}
