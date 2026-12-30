// Vermisst ein Dreiecksnetz, waehrend es gelesen wird: Volumen und Flaechen, getrennt nach senkrecht (Waende), oben, unten
// und frei haengend. Die Dreiecke selbst werden nicht aufbewahrt.

export type Point = readonly [number, number, number];

export interface MeshMeasure {
  volumeMm3: number;
  sideAreaMm2: number;
  upAreaMm2: number;
  downAreaMm2: number;
  // Nach unten zeigende Flaechen ueber dem Druckbett
  overhangAreaMm2: number;
}

// Ab dieser Neigung (45 Grad) gilt eine Flaeche als Deckel oder Boden statt als Wand
const FLAT = Math.SQRT1_2;
const BED_TOLERANCE_MM = 0.5;

export interface Meter {
  add: (a: Point, b: Point, c: Point) => void;
  result: () => MeshMeasure;
}

export function createMeter(): Meter {
  let volume = 0;
  let side = 0;
  let up = 0;
  let down = 0;
  let minZ = Number.POSITIVE_INFINITY;
  // Unterseiten mit ihrer Hoehe - ob sie auf dem Bett liegen, steht erst am Ende fest
  const undersides: { z: number; area: number }[] = [];
  return {
    add: (a, b, c) => {
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const vz = c[2] - a[2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const length = Math.hypot(nx, ny, nz);
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      const lowest = Math.min(a[2], b[2], c[2]);
      minZ = Math.min(minZ, lowest);
      if (length === 0) {
        return;
      }
      const area = length / 2;
      if (nz / length > FLAT) {
        up += area;
      } else if (nz / length < -FLAT) {
        down += area;
        undersides.push({ z: lowest, area });
      } else {
        side += area;
      }
    },
    result: () => ({
      volumeMm3: Math.abs(volume),
      sideAreaMm2: side,
      upAreaMm2: up,
      downAreaMm2: down,
      overhangAreaMm2: undersides.filter((face) => face.z > minZ + BED_TOLERANCE_MM).reduce((sum, face) => sum + face.area, 0)
    })
  };
}
