import type { Inventory } from "@filapilot/shared";

// Schalter je Lager "Leergewicht und Wiegen verwenden". Ohne Angabe (Lager unbekannt oder noch nicht geladen) gilt: eingeschaltet.
export function tareEnabledFor(inventories: readonly Inventory[], inventoryId: string | null | undefined): boolean {
  return inventories.find((inventory) => inventory.id === inventoryId)?.tareWeightEnabled ?? true;
}

// Fuer Stammdaten, die fuer alle Lager gelten (Standard-Leergewicht je Hersteller): zeigen, solange irgendein Lager es verwendet.
export function anyTareEnabled(inventories: readonly Inventory[]): boolean {
  return inventories.length === 0 || inventories.some((inventory) => inventory.tareWeightEnabled);
}

// Was beim Speichern einer Spule ans Server geht: ist das Feld ausgeblendet, bleibt ein gespeicherter Wert unveraendert.
export function tareToSave(enabled: boolean, input: string, original: number | null | undefined): number | null {
  if (!enabled) {
    return original ?? null;
  }
  return input.trim() ? Number(input) : null;
}
