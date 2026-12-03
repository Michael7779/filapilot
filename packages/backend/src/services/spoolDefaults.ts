import type { Prisma } from "@prisma/client";

type Db = Pick<Prisma.TransactionClient, "spool" | "material" | "manufacturer" | "inventory">;

export interface SpoolDefaults {
  tareWeightG: number | null;
  location: string | null;
  purchasePriceCents: number | null;
}

// Standardwerte fuer eine Spule, die ohne Eingabe eines Benutzers angelegt wird (Bambu-Cloud): Leergewicht des Herstellers,
// Lagerort des Lagers, Preis = zuletzt eingetragener Preis desselben Herstellers und Materials (egal welche Lieferform, denn die
// kennt die Cloud nicht), sonst der Richtpreis des Materials. Unbekanntes bleibt leer.
export async function defaultsForNewSpool(db: Db, ids: { inventoryId: string; manufacturerId: string; materialId: string }): Promise<SpoolDefaults> {
  const [manufacturer, inventory, material, lastPriced] = await Promise.all([
    db.manufacturer.findUnique({ where: { id: ids.manufacturerId }, select: { defaultTareWeightG: true } }),
    db.inventory.findUnique({ where: { id: ids.inventoryId }, select: { defaultLocation: true, tareWeightEnabled: true } }),
    db.material.findUnique({ where: { id: ids.materialId }, select: { priceWithSpoolCents: true, priceRefillCents: true } }),
    db.spool.findFirst({
      where: { manufacturerId: ids.manufacturerId, materialId: ids.materialId, purchasePriceCents: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { purchasePriceCents: true }
    })
  ]);
  return {
    tareWeightG: inventory?.tareWeightEnabled === false ? null : (manufacturer?.defaultTareWeightG ?? null),
    location: inventory?.defaultLocation ?? null,
    purchasePriceCents: lastPriced?.purchasePriceCents ?? material?.priceWithSpoolCents ?? material?.priceRefillCents ?? null
  };
}
