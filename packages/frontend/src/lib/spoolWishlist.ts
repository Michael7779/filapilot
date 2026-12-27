import { catalogColorFor, type SpoolWithRelations, type WishlistDelivery } from "@filapilot/shared";
import { apiRequest } from "./api.js";

// Die Lieferform kennt man nur bei einer ungeoeffneten Spule; bei einer angebrochenen bleibt sie offen (egal).
function wishlistDeliveryOf(spool: SpoolWithRelations): WishlistDelivery {
  if (spool.openedAt !== null) {
    return "ANY";
  }
  return spool.isRefill ? "REFILL" : "SPOOL";
}

export async function addSpoolToWishlist(spool: SpoolWithRelations): Promise<void> {
  // Gibt es die Farbe der Spule beim Hersteller unter anderem Namen (z.B. altes "Schwarz" = "Anthrazit"), kommt der Name aus dessen Liste
  const catalogColor = catalogColorFor(spool.manufacturerName, spool.materialName, { name: spool.colorName, hex: spool.colorHex });
  const colorName = catalogColor?.name ?? spool.colorName;
  await apiRequest("/wishlist", {
    method: "POST",
    body: JSON.stringify({
      title: `${spool.manufacturerName} ${spool.materialName} ${colorName}`,
      manufacturerId: spool.manufacturerId,
      materialId: spool.materialId,
      colorName,
      colorHex: catalogColor?.hex ?? spool.colorHex,
      delivery: wishlistDeliveryOf(spool)
    })
  });
}

// Fuer mehrere markierte Spulen: je Filament (Hersteller, Material, Farbe) ein Wunsch, und keiner, den es schon gibt.
export function wishlistCandidates(spools: readonly SpoolWithRelations[], wishlistedIds: ReadonlySet<string>): SpoolWithRelations[] {
  const byFilament = new Map<string, SpoolWithRelations>();
  for (const spool of spools) {
    const key = [spool.manufacturerId, spool.materialId, spool.colorName.trim().toLowerCase()].join("|");
    if (!wishlistedIds.has(spool.id) && !byFilament.has(key)) {
      byFilament.set(key, spool);
    }
  }
  return [...byFilament.values()];
}
