import type { Inventory, PrinterPublic } from "@filapilot/shared";
import { sortAlphabetically } from "./sortAlphabetically.js";

type Option = Pick<Inventory, "id" | "name" | "role">;

// Mit diesen Lagern kann der Drucker geteilt werden: solche, in denen man Besitzer ist, und die schon mitnutzenden (zum Beenden).
export function shareOptions<T extends Option>(printer: Pick<PrinterPublic, "inventoryId" | "sharedInventoryIds">, inventories: readonly T[], locale: string): T[] {
  const options = inventories.filter(
    (inventory) => inventory.id !== printer.inventoryId && (inventory.role === "OWNER" || printer.sharedInventoryIds.includes(inventory.id))
  );
  return sortAlphabetically(options, (inventory) => inventory.name, locale);
}
