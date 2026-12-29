// Die eine Stelle, die entscheidet, welche Spulen im Bestand eine neue Spule aus der Cloud sein koennten (Abgleich und Import).
// Leitgedanke: eine neue Cloud-Spule ist fast immer eine, die schon im Bestand liegt. Deshalb werden Vorschlaege grosszuegig
// gesammelt, jede unbenutzte Spule bleibt waehlbar, und entschieden wird vom Benutzer.
import type { Prisma } from "@prisma/client";
import { colorDistanceSquared, type BambuSpoolOption, type BambuSyncCandidate } from "@filapilot/shared";
import { materialKey } from "./materialNames.js";
import { MAX_ASK_COLOR_DISTANCE_SQUARED, MAX_COLOR_DISTANCE_SQUARED } from "./unopenedSpoolMatch.js";

type Db = Pick<Prisma.TransactionClient, "spool">;

export interface SeenSpool {
  // null = den Hersteller gibt es im Bestand noch nicht
  manufacturerId: string | null;
  materialName: string;
  typeName: string;
  colorHex: string | null;
  colorName: string;
}

export interface StockSpool {
  id: string;
  inventoryId: string;
  manufacturerId: string;
  manufacturerName: string;
  materialName: string;
  colorName: string;
  colorHex: string | null;
  location: string | null;
  purchasedAt: Date | null;
  purchasePriceCents: number | null;
  openedAt: Date | null;
  initialWeightG: number;
  remainingWeightG: number;
}

export interface LikelySpool extends StockSpool {
  closeColor: boolean;
  // Gleiches Material, gleiche Farbe und noch unbenutzt: solche Rollen sind austauschbar und werden vorausgewaehlt
  exact: boolean;
}

export interface Recognition {
  likely: LikelySpool[];
  others: StockSpool[];
}

const MAX_LIKELY = 10;
const MAX_OTHERS = 200;

// Unbenutzt: ungeoeffnet, oder als geoeffnet markiert bzw. ins AMS gelegt und noch voll.
export function isUnused(spool: Pick<StockSpool, "openedAt" | "initialWeightG" | "remainingWeightG">): boolean {
  return spool.openedAt === null || spool.remainingWeightG >= spool.initialWeightG;
}

const sameColorName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

interface Rating {
  // 0 = Material und Farbe stimmen, 1 = Material stimmt, Farbe aehnlich, 2 = nur die Art und die Farbe stimmen
  tier: 0 | 1 | 2;
  distance: number;
  closeColor: boolean;
}

function rate(spool: StockSpool, seen: SeenSpool): Rating | null {
  if (spool.manufacturerId !== seen.manufacturerId) {
    return null;
  }
  const known = seen.colorHex && spool.colorHex ? colorDistanceSquared(seen.colorHex, spool.colorHex) : null;
  const distance = known ?? Number.MAX_SAFE_INTEGER;
  const closeColor = distance <= MAX_COLOR_DISTANCE_SQUARED || sameColorName(spool.colorName, seen.colorName);
  const material = materialKey(spool.materialName);
  if (material === materialKey(seen.materialName)) {
    if (closeColor) {
      return { tier: 0, distance, closeColor };
    }
    const similar = spool.openedAt === null && (known === null || known <= MAX_ASK_COLOR_DISTANCE_SQUARED);
    return similar ? { tier: 1, distance, closeColor } : null;
  }
  return closeColor && spool.openedAt === null && material.startsWith(materialKey(seen.typeName)) ? { tier: 2, distance, closeColor } : null;
}

// "stock" sind nicht verbundene, nicht archivierte Spulen, die aeltesten zuerst.
export function recognizeSpool(stock: readonly StockSpool[], seen: SeenSpool): Recognition {
  const rated = stock.flatMap((spool) => {
    const rating = rate(spool, seen);
    return rating ? [{ spool, rating }] : [];
  });
  rated.sort(
    (a, b) => a.rating.tier - b.rating.tier || Number(a.spool.openedAt !== null) - Number(b.spool.openedAt !== null) || a.rating.distance - b.rating.distance
  );
  const likely = rated.slice(0, MAX_LIKELY).map(({ spool, rating }) => ({ ...spool, closeColor: rating.closeColor, exact: rating.tier === 0 && isUnused(spool) }));
  const suggested = new Set(likely.map((spool) => spool.id));
  const others = stock.filter((spool) => !suggested.has(spool.id) && isUnused(spool)).slice(0, MAX_OTHERS);
  return { likely, others };
}

// Alle Spulen der Lager, die noch mit keiner Cloud- oder Spoolman-Spule verbunden sind.
export async function loadStock(db: Db, inventoryIds: string[]): Promise<StockSpool[]> {
  const spools = await db.spool.findMany({
    where: { inventoryId: { in: inventoryIds }, archivedAt: null, transferId: null, bambuCloudId: null, spoolmanId: null },
    select: {
      id: true,
      inventoryId: true,
      manufacturerId: true,
      manufacturer: { select: { name: true } },
      material: { select: { name: true } },
      colorName: true,
      colorHex: true,
      location: true,
      purchasedAt: true,
      purchasePriceCents: true,
      openedAt: true,
      initialWeightG: true,
      remainingWeightG: true
    },
    orderBy: { createdAt: "asc" },
    take: 2000
  });
  return spools.map(({ manufacturer, material, ...spool }) => ({ ...spool, manufacturerName: manufacturer.name, materialName: material.name }));
}

// Ein Vorschlag fuer die Rueckfrage. Steht er unter einem anderen Material als gemeldet, wird das Material genannt.
export function toCandidate(spool: LikelySpool, seen: SeenSpool, inventoryName?: string): BambuSyncCandidate {
  const otherMaterial = materialKey(spool.materialName) !== materialKey(seen.materialName);
  return {
    spoolId: spool.id,
    label: otherMaterial ? `${spool.materialName} ${spool.colorName}` : spool.colorName,
    colorHex: spool.colorHex,
    closeColor: spool.closeColor,
    exact: spool.exact,
    openedRemainingG: spool.openedAt ? spool.remainingWeightG : null,
    location: spool.location,
    purchasedAt: spool.purchasedAt?.toISOString() ?? null,
    purchasePriceCents: spool.purchasePriceCents,
    archived: false,
    ...(inventoryName === undefined ? {} : { inventoryName })
  };
}

export function toOption(spool: StockSpool, inventoryName?: string): BambuSpoolOption {
  const label = [`${spool.manufacturerName} ${spool.materialName} ${spool.colorName}`, spool.location].filter(Boolean).join(" · ");
  return { spoolId: spool.id, label, ...(inventoryName === undefined ? {} : { inventoryName }) };
}
