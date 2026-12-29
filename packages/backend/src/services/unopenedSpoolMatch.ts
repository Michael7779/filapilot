import type { Prisma } from "@prisma/client";
import { colorDistanceSquared } from "@filapilot/shared";

type Db = Pick<Prisma.TransactionClient, "spool">;

// Zwei Farben gelten als "dieselbe" Spule, wenn ihr RGB-Abstand hier drunter bleibt (Quadrat, siehe
// colorDistanceSquared - kein sqrt noetig). Schwellwert so gewaehlt, dass minimale Abweichungen zwischen dem
// von Hand eingetragenen Hex-Wert und dem von der Bambu-Cloud/AMS gemeldeten (z.B. #FFFFFF vs. #F5F5F0 fuer
// dasselbe "Weiss") noch zusammenfallen, aber deutlich unterschiedliche benannte Farben (z.B. Weiss vs. Beige,
// Abstand > 9000) sicher nicht. Entspricht einem euklidischen Abstand von ca. 30.
export const MAX_COLOR_DISTANCE_SQUARED = 900;

// Findet fuer den Spoolman-Import (ohne Rueckfrage) eine noch ungeoeffnete, noch nicht extern verknuepfte Spule mit
// gleichem Hersteller/Material und einer sehr aehnlichen Farbe im selben Lager - Grundlage fuer "verknuepfen statt
// neu anlegen" bei Cloud-/Spoolman-Import, damit eine schon im Bestand liegende neue Spule nicht doppelt gezaehlt
// wird. Ohne bekannte Farbe (colorHex null) wird nicht gesucht - zu unsicher, um automatisch etwas vorzuschlagen.
// Mehrere gleich benannte Treffer sind austauschbar (die aelteste gewinnt), verschieden benannte gelten als mehrdeutig (null).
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
      transferId: null,
      bambuCloudId: null,
      spoolmanId: null
    },
    select: { id: true, colorHex: true, colorName: true },
    orderBy: { createdAt: "asc" },
    take: 50
  });
  const close = candidates.filter(
    (candidate) => candidate.colorHex && colorDistanceSquared(colorHex, candidate.colorHex) <= MAX_COLOR_DISTANCE_SQUARED
  );
  const [only] = close;
  const names = new Set(close.map((candidate) => candidate.colorName?.trim().toLowerCase() ?? candidate.id));
  return names.size === 1 && only ? { id: only.id } : null;
}

// Ab diesem Farbabstand (Quadrat) wird eine ungeoeffnete Spule bei der Rueckfrage nicht mehr angeboten (Schwarz gegen Dunkelgrau
// liegt noch darunter, Schwarz gegen Weiss, Rot oder Blau weit darueber).
export const MAX_ASK_COLOR_DISTANCE_SQUARED = 5000;
const MAX_CANDIDATES = 10;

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
