import type { Inventory } from "@filapilot/shared";
import { sortAlphabetically } from "./sortAlphabetically.js";

// Ziel-Lager fuer verschobene Spulen: alle anderen, in denen man bearbeiten darf, alphabetisch.
export function moveTargets(inventories: readonly Inventory[], sourceId: string, locale: string): Inventory[] {
  return sortAlphabetically(
    inventories.filter((entry) => entry.id !== sourceId && (entry.role === "OWNER" || entry.role === "EDITOR")),
    (entry) => entry.name,
    locale
  );
}
