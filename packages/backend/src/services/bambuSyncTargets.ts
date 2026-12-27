import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/apiResult.js";
import { linkedInventoryIds } from "./printerSharing.js";

// In welche Lager eine neue Cloud-Spule gehen kann. Teilt sich das abgeglichene Lager einen Drucker mit anderen (ab 0.81.0),
// entscheidet der Abgleich bei neuen Spulen nicht allein: die Spule kann in jedem dieser Lager liegen.
export interface SyncTargets {
  shared: boolean;
  // Das abgeglichene Lager zuerst, dann die mitnutzenden, in denen der Benutzer bearbeiten darf
  inventories: { id: string; name: string }[];
}

export async function loadSyncTargets(
  tx: Prisma.TransactionClient,
  inventory: { id: string; name: string },
  editableIds: readonly string[] | undefined
): Promise<SyncTargets> {
  const linked = await linkedInventoryIds(tx, inventory.id);
  // Ohne Benutzer (automatischer Abgleich) wird nur gefragt, nie in einem anderen Lager angelegt
  const allowed = linked.filter((id) => editableIds === undefined || editableIds.includes(id));
  const others = await tx.inventory.findMany({ where: { id: { in: allowed } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return { shared: linked.length > 0, inventories: [{ id: inventory.id, name: inventory.name }, ...others] };
}

export function assertKnownTargets(targets: SyncTargets, wanted: Record<string, string>): void {
  if (Object.values(wanted).some((id) => !targets.inventories.some((inventory) => inventory.id === id))) {
    throw new AppError("NOT_FOUND", "Lager wurde nicht gefunden.");
  }
}
