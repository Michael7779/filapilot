import { tareEnabledFor } from "../lib/tareWeight.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";

// Ob im Lager dieser ID Leergewicht und "Wiegen" verwendet werden.
export function useTareWeightEnabled(inventoryId: string | null | undefined): boolean {
  return useInventoryStore((state) => tareEnabledFor(state.inventories, inventoryId));
}
