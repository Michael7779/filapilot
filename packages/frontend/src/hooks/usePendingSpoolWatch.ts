import { useEffect, useRef } from "react";
import type { BambuConnectionInfo } from "@filapilot/shared";
import { claimPendingPrompt, isNewSync, type SeenSync } from "../lib/pendingSpoolPrompt.js";
import { watchWhileVisible } from "../lib/watchWhileVisible.js";

const CHECK_INTERVAL_MS = 60 * 1000;

interface PendingSpoolWatchInput {
  inventoryId: string | null;
  connection: BambuConnectionInfo | null;
  canEdit: boolean;
  syncing: boolean;
  loadConnection: () => Promise<void>;
  // Die Liste still nachladen
  reload: () => void;
  // Die offenen Fragen holen und den Dialog oeffnen
  ask: () => void;
}

// Der automatische Abgleich laeuft auf dem Server und kann selbst kein Fenster oeffnen. Deshalb schaut die offene
// Spulen-Seite jede Minute nach: gab es einen neuen Abgleich, wird die Liste nachgeladen; warten neue Cloud-Spulen
// auf eine Entscheidung, oeffnet sich die Rueckfrage.
export function usePendingSpoolWatch({ inventoryId, connection, canEdit, syncing, loadConnection, reload, ask }: PendingSpoolWatchInput): void {
  const seen = useRef<SeenSync | null>(null);

  useEffect(() => watchWhileVisible(() => void loadConnection(), CHECK_INTERVAL_MS, document), [loadConnection]);

  // Nur auf einen neu geladenen Stand reagieren: Nach dem Beantworten liegt kurz noch der alte vor.
  useEffect(() => {
    if (!inventoryId || !connection?.connected) {
      return;
    }
    const current = { inventoryId, lastSyncAt: connection.lastSyncAt };
    if (isNewSync(seen.current, current)) {
      reload();
    }
    seen.current = current;
    // Jedes Overlay zaehlt, damit die Rueckfrage nicht ueber ein offenes Formular springt.
    const blocked = syncing || document.querySelector(".fixed.inset-0") !== null;
    if (canEdit && claimPendingPrompt(inventoryId, connection.pendingSpools, blocked)) {
      ask();
    }
  }, [connection]);
}
