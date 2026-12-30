// Kleine Koerper als Dreiecksnetz fuer die Tests (Flaechen nach aussen gerichtet).
export type Point = readonly [number, number, number];
export type Triangle = readonly [Point, Point, Point];

export function boxTriangles(width: number, depth: number, height: number, z = 0): Triangle[] {
  const p: Point[] = [
    [0, 0, z],
    [width, 0, z],
    [width, depth, z],
    [0, depth, z],
    [0, 0, z + height],
    [width, 0, z + height],
    [width, depth, z + height],
    [0, depth, z + height]
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4],
    [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]
  ];
  return faces.map(([a = 0, b = 0, c = 0]) => [p[a], p[b], p[c]] as unknown as Triangle);
}

// Duenne Saeule mit breiter Platte obendrauf - die Platte haengt frei in der Luft
export const tableTriangles = (): Triangle[] => [
  ...boxTriangles(10, 10, 30).map((tri) => tri.map(([x, y, z]) => [x + 25, y + 25, z] as const) as unknown as Triangle),
  ...boxTriangles(60, 60, 4, 30)
];

const asciiFacet = (tri: Triangle): string => {
  const vertices = tri.map((v) => ["vertex", ...v].join(" ")).join("\n");
  return ["facet normal 0 0 0", "outer loop", vertices, "endloop", "endfacet", ""].join("\n");
};

export const asciiStl = (triangles: readonly Triangle[]): string => ["solid s\n", ...triangles.map(asciiFacet), "endsolid s\n"].join("");

export function binaryStl(triangles: readonly Triangle[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(84 + triangles.length * 50);
  const view = new DataView(bytes.buffer);
  view.setUint32(80, triangles.length, true);
  triangles.forEach((tri, index) => {
    tri.flat().forEach((value, position) => view.setFloat32(84 + index * 50 + 12 + position * 4, value, true));
  });
  return bytes;
}

// Ein <object> mit Netz, wie es in einer 3MF-Datei steht
export function meshObject(id: number, triangles: readonly Triangle[], paint?: string): string {
  const vertices = triangles.flat().map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`);
  const faces = triangles.map((_, index) => {
    const painted = paint && index === 0 ? ` paint_color="${paint}"` : "";
    return `<triangle v1="${index * 3}" v2="${index * 3 + 1}" v3="${index * 3 + 2}"${painted}/>`;
  });
  return `<object id="${id}" type="model"><mesh><vertices>${vertices.join("")}</vertices><triangles>${faces.join("")}</triangles></mesh></object>`;
}
