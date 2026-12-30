// Liest die Dreiecke einer STL-Datei (binaer oder Text) und gibt sie an den Vermesser weiter.

import type { Meter, Point } from "./meshMeter.js";

const HEADER_BYTES = 84;
const TRIANGLE_BYTES = 50;

function readBinary(data: DataView, count: number, meter: Meter): void {
  for (let index = 0; index < count; index += 1) {
    const start = HEADER_BYTES + index * TRIANGLE_BYTES + 12;
    const point = (corner: number): Point => [
      data.getFloat32(start + corner * 12, true),
      data.getFloat32(start + corner * 12 + 4, true),
      data.getFloat32(start + corner * 12 + 8, true)
    ];
    meter.add(point(0), point(1), point(2));
  }
}

function readText(text: string, meter: Meter): number {
  let corners: Point[] = [];
  let count = 0;
  for (const match of text.matchAll(/vertex[ \t]+(\S+)[ \t]+(\S+)[ \t]+(\S+)/g)) {
    corners.push([Number(match[1]), Number(match[2]), Number(match[3])]);
    const [a, b, c] = corners;
    if (a && b && c) {
      meter.add(a, b, c);
      count += 1;
      corners = [];
    }
  }
  return count;
}

// Gibt die Anzahl der gelesenen Dreiecke zurueck (0 = keine STL-Datei)
export function readStl(buffer: ArrayBuffer, meter: Meter): number {
  const data = new DataView(buffer);
  if (buffer.byteLength >= HEADER_BYTES) {
    const count = data.getUint32(80, true);
    // Binaer ist, was genau so lang ist wie angekuendigt - auch wenn die Kopfzeile mit "solid" beginnt
    if (HEADER_BYTES + count * TRIANGLE_BYTES === buffer.byteLength) {
      readBinary(data, count, meter);
      return count;
    }
  }
  return readText(new TextDecoder().decode(buffer), meter);
}
