import type { Prisma } from "@prisma/client";

// Ob in diesem Lager Leergewicht und "Wiegen" verwendet werden (Schalter des Besitzers).
export async function usesTareWeight(db: Pick<Prisma.TransactionClient, "inventory">, inventoryId: string): Promise<boolean> {
  const inventory = await db.inventory.findUnique({ where: { id: inventoryId }, select: { tareWeightEnabled: true } });
  return inventory?.tareWeightEnabled ?? true;
}
