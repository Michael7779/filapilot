import { useState } from "react";
import {
  addBulkEntry,
  bulkEntryKey,
  bulkGroupKey,
  changeBulkCount,
  changeBulkPackaging,
  suggestPrice,
  type BulkSpoolEntry,
  type Material,
  type SpoolPriceSuggestion
} from "@filapilot/shared";

type NewEntry = Omit<BulkSpoolEntry, "count">;

export interface BulkSpoolEntries {
  entries: BulkSpoolEntry[];
  // Preis je Gruppe (Hersteller + Material + Lieferform + Gewicht) als Euro-Text
  prices: Record<string, string>;
  setPrice: (groupKey: string, value: string) => void;
  add: (entry: NewEntry, count?: number) => void;
  changeCount: (entryKey: string, delta: number) => void;
  setPackaging: (entry: BulkSpoolEntry, isRefill: boolean) => void;
}

// Die Spulen-Liste des Dialogs "Mehrere Spulen" samt Preisen. Eine neue Gruppe bekommt den Preisvorschlag wie beim einzelnen
// Anlegen (zuletzt eingetragener Preis, sonst Richtpreis des Materials); von Hand Geaendertes bleibt.
export function useBulkSpoolEntries(materials: Material[], priceSuggestions: SpoolPriceSuggestion[]): BulkSpoolEntries {
  const [entries, setEntries] = useState<BulkSpoolEntry[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});

  function ensurePrice(entry: NewEntry): void {
    const groupKey = bulkGroupKey(entry);
    const material = materials.find((candidate) => candidate.id === entry.materialId);
    const suggested = suggestPrice(priceSuggestions, material, entry.manufacturerId, entry.isRefill);
    setPrices((current) => (groupKey in current ? current : { ...current, [groupKey]: suggested ? String(suggested.priceCents / 100) : "" }));
  }

  return {
    entries,
    prices,
    setPrice: (groupKey, value) => setPrices((current) => ({ ...current, [groupKey]: value })),
    add: (entry, count = 1) => {
      ensurePrice(entry);
      setEntries((current) => addBulkEntry(current, entry, count));
    },
    changeCount: (entryKey, delta) => setEntries((current) => changeBulkCount(current, entryKey, delta)),
    setPackaging: (entry, isRefill) => {
      ensurePrice({ ...entry, isRefill });
      setEntries((current) => changeBulkPackaging(current, entry, isRefill));
    }
  };
}

export const countOfColor = (entries: BulkSpoolEntry[], entry: NewEntry): number =>
  entries.find((existing) => bulkEntryKey(existing) === bulkEntryKey(entry))?.count ?? 0;
