import type { Prisma } from "@prisma/client";
import { colorDistanceSquared } from "@filapilot/shared";
import { materialKey } from "./materialNames.js";

type Db = Pick<Prisma.TransactionClient, "spool">;

// Zwei Farben gelten als "dieselbe" Spule, wenn ihr RGB-Abstand hier drunter bleibt (Quadrat, siehe
// colorDistanceSquared - kein sqrt noetig). Schwellwert so gewaehlt, dass minimale Abweichungen zwischen dem
// von Hand eingetragenen Hex-Wert und dem von der Bambu-Cloud/AMS gemeldeten (z.B. #FFFFFF vs. #F5F5F0 fuer
// dasselbe "Weiss") noch zusammenfallen, aber deutlich unterschiedliche benannte Farben (z.B. Weiss vs. Beige,
// Abstand > 9000) sicher nicht. Entspricht einem euklidischen Abstand von ca. 30.
export const MAX_COLOR_DISTANCE_SQUARED = 900;

// Findet EINDEUTIG (genau ein Treffer, sonst null) eine noch ungeoeffnete, noch nicht extern verknuepfte Spule mit
// gleichem Hersteller/Material und einer sehr aehnlichen Farbe im selben Lager - Grundlage fuer "verknuepfen statt
// neu anlegen" bei Cloud-/Spoolman-Import, damit eine schon im Bestand liegende neue Spule nicht doppelt gezaehlt
// wird. Ohne bekannte Farbe (colorHex null) wird nicht gesucht - zu unsicher, um automatisch etwas vorzuschlagen.
// Mehrere Kandidaten innerhalb der Toleranz gelten als mehrdeutig (null) statt irgendeinen zu raten.
export async function findUnopenedMatch(
  db: Db,
  inventoryId: string,
  manufacturerId: string,
  materialId: string,
  colorHex: string | null
): Promise<{ id: string } | null> {
  if (!colorHex) {
    return null;
  }
  const candidates = await db.spool.findMany({
    where: {
      inventoryId,
      manufacturerId,
      materialId,
      colorHex: { not: null },
      openedAt: null,
      archivedAt: null,
      bambuCloudId: null,
      spoolmanId: null
    },
    select: { id: true, colorHex: true },
    take: 50
  });
  const close = candidates.filter(
    (candidate) => candidate.colorHex && colorDistanceSquared(colorHex, candidate.colorHex) <= MAX_COLOR_DISTANCE_SQUARED
  );
  const [only] = close;
  return close.length === 1 && only ? { id: only.id } : null;
}

// Ab diesem Farbabstand (Quadrat) wird eine ungeoeffnete Spule bei der Rueckfrage nicht mehr angeboten (Schwarz gegen Dunkelgrau
// liegt noch darunter, Schwarz gegen Weiss, Rot oder Blau weit darueber).
export const MAX_ASK_COLOR_DISTANCE_SQUARED = 5000;
const MAX_CANDIDATES = 10;

export function inInventories(inventoryId: string | string[]): string | { in: string[] } {
  return typeof inventoryId === "string" ? inventoryId : { in: inventoryId };
}

export interface UnopenedCandidate {
  id: string;
  inventoryId: string;
  colorHex: string | null;
  colorName: string;
  location: string | null;
  purchasedAt: Date | null;
  purchasePriceCents: number | null;
  closeColor: boolean;
  // Nur gesetzt, wenn die Spule unter einem anderen Material steht als die Cloud meldet
  materialName?: string;
}

// Ordnet Spulen nach Farbaehnlichkeit zur Cloud-Farbe: die naechste zuerst, deutlich andere Farben fallen weg, unbekannte Farben
// (auf einer der beiden Seiten) bleiben hinten dabei. Bei gleichem Abstand bleibt die uebergebene Reihenfolge (aelteste zuerst).
export function rankByColor<T extends { colorHex: string | null }>(spools: readonly T[], colorHex: string | null): (T & { closeColor: boolean })[] {
  const rated = spools.flatMap((spool) => {
    if (!colorHex || !spool.colorHex) {
      return [{ spool, distance: Number.MAX_SAFE_INTEGER }];
    }
    const distance = colorDistanceSquared(colorHex, spool.colorHex);
    return distance <= MAX_ASK_COLOR_DISTANCE_SQUARED ? [{ spool, distance }] : [];
  });
  rated.sort((a, b) => a.distance - b.distance);
  return rated.slice(0, MAX_CANDIDATES).map(({ spool, distance }) => ({ ...spool, closeColor: distance <= MAX_COLOR_DISTANCE_SQUARED }));
}

// Alle ungeoeffneten, nicht archivierten, noch nicht verknuepften Spulen mit gleichem Hersteller und Material im selben Lager, die
// zu einer neuen Cloud-Spule passen koennten - Grundlage fuer die Rueckfrage "ist das eine dieser Spulen?". Spulen ohne bekannte
// Farbe werden mit angeboten (die Farbe wurde evtl. nie eingetragen), Spulen mit deutlich anderer Farbe nicht. Die naechste Farbe
// steht vorn; "closeColor" heisst: so aehnlich, dass der Abgleich sie allein als dieselbe Spule erkennen wuerde.
export async function findUnopenedCandidates(
  db: Db,
  inventoryId: string | string[],
  manufacturerId: string,
  materialId: string,
  colorHex: string | null
): Promise<UnopenedCandidate[]> {
  const spools = await db.spool.findMany({
    where: { inventoryId: inInventories(inventoryId), manufacturerId, materialId, openedAt: null, archivedAt: null, bambuCloudId: null, spoolmanId: null },
    select: { id: true, inventoryId: true, colorHex: true, colorName: true, location: true, purchasedAt: true, purchasePriceCents: true },
    orderBy: { createdAt: "asc" },
    take: 50
  });
  return rankByColor(spools, colorHex);
}

// Kennt die App das gemeldete Material nicht, kann dieselbe Spule unter einem anders benannten stehen. Dann werden die ungeoeffneten
// Spulen des Herstellers mit fast gleicher Farbe angeboten, deren Material mit der Art beginnt ("ASA" passt zu "ASA Aero").
export async function findSameColorUnopened(
  db: Db,
  inventoryIds: string[],
  manufacturerId: string,
  typeName: string,
  colorHex: string | null
): Promise<UnopenedCandidate[]> {
  const spools = await db.spool.findMany({
    where: { inventoryId: { in: inventoryIds }, manufacturerId, openedAt: null, archivedAt: null, bambuCloudId: null, spoolmanId: null },
    select: { id: true, inventoryId: true, colorHex: true, colorName: true, location: true, purchasedAt: true, purchasePriceCents: true, material: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
    take: 200
  });
  const type = materialKey(typeName);
  const sameType = spools.flatMap(({ material, ...spool }) => (materialKey(material.name).startsWith(type) ? [{ ...spool, materialName: material.name }] : []));
  return rankByColor(sameType, colorHex).filter((candidate) => candidate.closeColor);
}
