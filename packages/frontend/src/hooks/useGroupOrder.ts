import { useEffect, useState } from "react";
import type { PeerMe, RemoteSource } from "@filapilot/shared";
import { setGroupConnection } from "../lib/apiPath.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";

export type GroupOrderKind = "filamentOrder" | "sizzleOrder";

export interface GroupOrder {
  // Verbindungen, bei denen diese Sammelbestellung freigegeben ist
  sources: RemoteSource[];
  // Gerade angezeigt: die Liste bei dieser Verbindung; null = die eigene
  group: { connectionId: string; name: string; me: PeerMe } | null;
  choose: (connectionId: string | null) => void;
}

export function useGroupOrder(kind: GroupOrderKind): GroupOrder {
  const all = useInventoryStore((state) => state.remoteSources);
  const [chosen, setChosen] = useState<string | null>(null);
  const sources = all.filter((source) => source.available && source.me?.[kind] === true);
  const source = sources.find((entry) => entry.connectionId === chosen);
  const group = source?.me ? { connectionId: source.connectionId, name: source.name, me: source.me } : null;

  // Beim Verlassen der Seite wieder beim eigenen Server
  useEffect(() => () => setGroupConnection(null), []);

  const choose = (connectionId: string | null): void => {
    // Vor dem neuen Aufbau der Liste, damit schon deren erste Anfrage richtig geht
    setGroupConnection(connectionId);
    setChosen(connectionId);
  };

  return { sources, group, choose };
}
