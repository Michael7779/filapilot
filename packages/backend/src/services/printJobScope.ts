import type { Prisma } from "@prisma/client";

// Zu welchem Lager ein Druck zaehlt: das beim Buchen vermerkte (Spule eines mitnutzenden Lagers), sonst das Lager des Druckers.
export function printJobsOfInventories(inventoryIds: string[]): Prisma.PrintJobWhereInput {
  return { OR: [{ inventoryId: { in: inventoryIds } }, { inventoryId: null, printer: { inventoryId: { in: inventoryIds } } }] };
}
