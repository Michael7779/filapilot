import { catalogColorFor, type Manufacturer, type Material, type SpoolWithRelations, type WishlistDelivery } from "@filapilot/shared";
import { apiRequest, localApiRequest } from "./api.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";

// Die Lieferform kennt man nur bei einer ungeoeffneten Spule; bei einer angebrochenen bleibt sie offen (egal).
function wishlistDeliveryOf(spool: SpoolWithRelations): WishlistDelivery {
  if (spool.openedAt !== null) {
    return "ANY";
  }
  return spool.isRefill ? "REFILL" : "SPOOL";
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

// Die Spule aus einer verbundenen Installation traegt deren Kennungen. Der Wunsch kommt in die eigene Liste, deshalb zaehlen die
// Namen; was es hier nicht gibt, bleibt leer (der Titel nennt es trotzdem).
async function ownCatalogIds(spool: SpoolWithRelations): Promise<{ manufacturerId: string | null; materialId: string | null }> {
  if (!useInventoryStore.getState().remote) {
    return { manufacturerId: spool.manufacturerId, materialId: spool.materialId };
  }
  const [manufacturers, materials] = await Promise.all([localApiRequest<Manufacturer[]>("/manufacturers"), localApiRequest<Material[]>("/materials")]);
  const manufacturerId = manufacturers.find((entry) => sameName(entry.name, spool.manufacturerName))?.id ?? null;
  const fitting = materials.filter((entry) => sameName(entry.name, spool.materialName) && (entry.manufacturerId === null || entry.manufacturerId === manufacturerId));
  const material = fitting.find((entry) => entry.manufacturerId !== null) ?? fitting[0];
  return { manufacturerId, materialId: manufacturerId ? (material?.id ?? null) : null };
}

export async function addSpoolToWishlist(spool: SpoolWithRelations): Promise<void> {
  // Gibt es die Farbe der Spule beim Hersteller unter anderem Namen (z.B. altes "Schwarz" = "Anthrazit"), kommt der Name aus dessen Liste
  const catalogColor = catalogColorFor(spool.manufacturerName, spool.materialName, { name: spool.colorName, hex: spool.colorHex });
  const colorName = catalogColor?.name ?? spool.colorName;
  await apiRequest("/wishlist", {
    method: "POST",
    body: JSON.stringify({
      title: `${spool.manufacturerName} ${spool.materialName} ${colorName}`,
      ...(await ownCatalogIds(spool)),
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
