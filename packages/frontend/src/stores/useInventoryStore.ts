import { create } from "zustand";
import type { Inventory, RemoteSource } from "@filapilot/shared";
import { apiRequest } from "../lib/api.js";
import { setRemoteConnection } from "../lib/apiPath.js";
import { useMaterialProfileStore } from "./useMaterialProfileStore.js";

// Auswahl "Alle Lager" (nur lesen, nur eigene Lager) - sonst die ID eines Lagers.
export const ALL_INVENTORIES = "all";
const STORAGE_KEY = "fp_inventory";
const REMOTE_PREFIX = "remote:";

// Ein Lager einer verbundenen Installation: welche Verbindung und welches Lager dort
export interface Selection {
  connectionId: string | null;
  id: string | null;
}

function readStoredSelection(): Selection {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored?.startsWith(REMOTE_PREFIX)) {
      const [connectionId = "", id = ""] = stored.slice(REMOTE_PREFIX.length).split(":");
      return { connectionId, id };
    }
    return { connectionId: null, id: stored };
  } catch {
    return { connectionId: null, id: null };
  }
}

function storeSelection({ connectionId, id }: Selection): void {
  try {
    localStorage.setItem(STORAGE_KEY, connectionId ? `${REMOTE_PREFIX}${connectionId}:${id ?? ""}` : (id ?? ""));
  } catch {
    // Speicher blockiert (z.B. privates Fenster): die Auswahl gilt dann nur bis zum Neuladen.
  }
}

// Gueltige Auswahl bestimmen: gemerktes Lager, sonst das erste; "Alle Lager" nur bei mindestens zwei Lagern.
export function resolveSelection(inventories: readonly Inventory[], wanted: string | null): string | null {
  if (inventories.length === 0) {
    return null;
  }
  if (wanted === ALL_INVENTORIES && inventories.length > 1) {
    return ALL_INVENTORIES;
  }
  if (wanted && inventories.some((inventory) => inventory.id === wanted)) {
    return wanted;
  }
  return inventories[0]?.id ?? null;
}

interface Context {
  // Die Lager, in denen die Lager-Seiten gerade arbeiten: die eigenen oder die der gewaehlten Verbindung
  inventories: Inventory[];
  remote: RemoteSource | null;
  selectedId: string | null;
}

// Aus der Wunsch-Auswahl den gueltigen Zustand: eine nicht (mehr) erreichbare Verbindung faellt auf die eigenen Lager zurueck.
export function resolveContext(own: Inventory[], sources: readonly RemoteSource[], wanted: Selection): Context {
  const usable = sources.filter((source) => source.available && source.inventories.length > 0);
  // Ohne eigenes Lager zeigt die App gleich das erste freigegebene
  const remote = usable.find((source) => source.connectionId === wanted.connectionId) ?? (own.length === 0 ? usable[0] : undefined) ?? null;
  if (!remote) {
    return { inventories: own, remote: null, selectedId: resolveSelection(own, wanted.connectionId ? null : wanted.id) };
  }
  const found = remote.inventories.find((inventory) => inventory.id === wanted.id) ?? remote.inventories[0];
  return { inventories: remote.inventories, remote, selectedId: found?.id ?? null };
}

interface InventoryState extends Context {
  ownInventories: Inventory[];
  remoteSources: RemoteSource[];
  loaded: boolean;
  load: () => Promise<void>;
  // Ohne Freigabe der Filamentverwaltung gibt es keine Lager, aber vielleicht eine Sammelbestellung bei einer Verbindung
  loadSources: () => Promise<void>;
  // Ohne connectionId: im aktuellen Zusammenhang bleiben, wenn es das Lager dort gibt, sonst die eigenen Lager
  select: (id: string, connectionId?: string | null) => void;
  reset: () => void;
}

const EMPTY = { ownInventories: [], remoteSources: [], inventories: [], remote: null, selectedId: null, loaded: false };

// Vor jedem Wechsel des Zusammenhangs: Anfragen umlenken und gemerkte Stammdaten verwerfen
function apply(context: Context, previous: RemoteSource | null): Context {
  setRemoteConnection(context.remote?.connectionId ?? null);
  if (previous?.connectionId !== context.remote?.connectionId) {
    useMaterialProfileStore.setState({ entries: null, loading: false });
  }
  return context;
}

export const useInventoryStore = create<InventoryState>((set, get) => ({
  ...EMPTY,
  load: async () => {
    const own = await apiRequest<Inventory[]>("/inventories");
    const current = get();
    const wanted = current.selectedId ? { connectionId: current.remote?.connectionId ?? null, id: current.selectedId } : readStoredSelection();
    const sources = apiRequest<RemoteSource[]>("/remote").catch(() => []);
    // Auf andere Installationen wird nur gewartet, wenn gerade dort etwas angezeigt werden soll
    if (!wanted.connectionId && own.length > 0) {
      set({ ownInventories: own, loaded: true, ...apply(resolveContext(own, current.remoteSources, wanted), current.remote) });
      set({ remoteSources: await sources });
      return;
    }
    const remoteSources = await sources;
    set({ ownInventories: own, remoteSources, loaded: true, ...apply(resolveContext(own, remoteSources, wanted), current.remote) });
  },
  loadSources: async () => {
    set({ remoteSources: await apiRequest<RemoteSource[]>("/remote").catch(() => []) });
  },
  select: (id, connectionId) => {
    const { ownInventories, remoteSources, remote, inventories } = get();
    const inContext = id === ALL_INVENTORIES || inventories.some((inventory) => inventory.id === id);
    const current = inContext ? (remote?.connectionId ?? null) : null;
    const target = connectionId === undefined ? current : connectionId;
    const context = apply(resolveContext(ownInventories, remoteSources, { connectionId: target, id }), remote);
    set(context);
    storeSelection({ connectionId: context.remote?.connectionId ?? null, id: context.selectedId });
  },
  reset: () => {
    setRemoteConnection(null);
    set(EMPTY);
  }
}));
