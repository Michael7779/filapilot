import { useState } from "react";
import { setIds } from "../lib/spoolSelection.js";
import type { SpoolSelection } from "../components/SpoolViews.js";

export interface SpoolSelectionState {
  // Fehlt, wenn hier nichts markiert werden darf; dann zeigt die Liste keine Haekchen.
  selection: SpoolSelection | undefined;
  selected: ReadonlySet<string>;
  setSelected: (next: ReadonlySet<string>) => void;
}

// Markierungen gelten je Lager: nach einem Lagerwechsel ist nichts mehr markiert.
export function useSpoolSelection(inventoryId: string | null, enabled: boolean): SpoolSelectionState {
  const [state, setState] = useState<{ inventoryId: string | null; ids: ReadonlySet<string> }>({ inventoryId, ids: new Set() });
  const selected: ReadonlySet<string> = state.inventoryId === inventoryId ? state.ids : new Set();
  const setSelected = (ids: ReadonlySet<string>): void => setState({ inventoryId, ids });
  const selection: SpoolSelection | undefined = enabled
    ? {
        selected,
        onToggle: (spoolId) => setSelected(setIds(selected, [spoolId], !selected.has(spoolId))),
        onToggleAll: (spoolIds, checked) => setSelected(setIds(selected, spoolIds, checked))
      }
    : undefined;
  return { selection, selected, setSelected };
}
