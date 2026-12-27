import type { Inventory, PrinterPublic } from "@filapilot/shared";

// Zeile ueber der Drucker-Karte: in der Uebersicht das Lager des Druckers, bei geteilten Druckern woher bzw. mit wem.
export function printerInventoryNote(
  printer: Pick<PrinterPublic, "inventoryId" | "inventoryName" | "sharedInventoryIds">,
  selectedId: string | null,
  inventories: readonly Pick<Inventory, "id" | "name">[]
): { key: "printers.sharedFrom" | "printers.sharedWith" | null; name: string } | null {
  if (selectedId === "all") {
    return { key: null, name: printer.inventoryName };
  }
  if (printer.inventoryId !== selectedId) {
    return { key: "printers.sharedFrom", name: printer.inventoryName };
  }
  const names = inventories.filter((inventory) => printer.sharedInventoryIds.includes(inventory.id)).map((inventory) => inventory.name);
  return names.length > 0 ? { key: "printers.sharedWith", name: names.join(", ") } : null;
}
