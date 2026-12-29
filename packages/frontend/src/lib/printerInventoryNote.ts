import type { TFunction } from "i18next";
import type { Inventory, PrinterPublic } from "@filapilot/shared";

// Zeile ueber der Drucker-Karte: in der Uebersicht das Lager des Druckers, bei geteilten Druckern woher bzw. mit wem.
export function printerInventoryNote(
  printer: Pick<PrinterPublic, "inventoryId" | "inventoryName" | "sharedInventoryIds">,
  selectedId: string | null,
  inventories: readonly Pick<Inventory, "id" | "name">[],
  t: TFunction
): string | null {
  if (selectedId === "all") {
    return printer.inventoryName;
  }
  const quoted = (name: string): string => t("printers.quotedName", { name });
  if (printer.inventoryId !== selectedId) {
    // Ein Lager, das einem nicht freigegeben ist, hat keinen Namen - dann keine Zeile
    if (!printer.inventoryName) {
      return null;
    }
    return t("printers.sharedFrom", { name: quoted(printer.inventoryName) });
  }
  const names = inventories.filter((inventory) => printer.sharedInventoryIds.includes(inventory.id)).map((inventory) => inventory.name);
  return names.length > 0 ? t("printers.sharedWith", { count: names.length, name: names.map(quoted).join(", ") }) : null;
}
