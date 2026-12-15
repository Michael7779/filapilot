import { create } from "zustand";
import type { MaterialProfileEntry } from "@filapilot/shared";
import { apiRequest } from "../lib/api.js";

interface MaterialProfileState {
  entries: MaterialProfileEntry[] | null;
  loading: boolean;
  // Laedt die Eigenschaften einmal und merkt sie sich (viele Spulenzeilen fragen gleichzeitig danach); force = neu laden
  load: (force?: boolean) => Promise<void>;
  set: (entries: MaterialProfileEntry[]) => void;
}

export const useMaterialProfileStore = create<MaterialProfileState>((set, get) => ({
  entries: null,
  loading: false,
  load: async (force = false) => {
    if (get().loading || (get().entries !== null && !force)) {
      return;
    }
    set({ loading: true });
    try {
      set({ entries: await apiRequest<MaterialProfileEntry[]>("/material-profiles"), loading: false });
    } catch {
      // Die Eigenschaften sind eine Zugabe: ohne sie bleibt die Spulenliste wie bisher, beim naechsten Oeffnen wird neu versucht
      set({ loading: false });
    }
  },
  set: (entries) => set({ entries })
}));
