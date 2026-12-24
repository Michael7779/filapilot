import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BambuSyncQuestion, BambuSyncSummary } from "@filapilot/shared";
import { apiRequest } from "../lib/api.js";
import { notePendingPrompted } from "../lib/pendingSpoolPrompt.js";
import { usePendingSpoolWatch } from "./usePendingSpoolWatch.js";
import type { useSpoolPageData } from "./useSpoolPageData.js";

// Abgleich mit der Bambu Cloud: Ergebnis-Hinweis und offene Rueckfragen.
export function useSpoolSync(selectedId: string | null, data: ReturnType<typeof useSpoolPageData>, canEdit: boolean) {
  const { load, loadConnection, connection } = data;
  const { t } = useTranslation();
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  // Neue Cloud-Spulen, bei denen nachgefragt wird, ob sie zu einer ungeoeffneten Spule im Bestand gehoeren (mit dem Lager, zu dem sie gehoeren)
  const [syncQuestions, setSyncQuestions] = useState<{ inventoryId: string; questions: BambuSyncQuestion[] } | null>(null);

  // Ergebnis eines Abgleichs anzeigen; gibt es Rueckfragen, oeffnet sich der Dialog dazu (Antwort = erneuter Abgleich mit den Entscheidungen).
  async function showSyncResult(inventoryId: string, result: BambuSyncSummary): Promise<void> {
    notePendingPrompted(inventoryId, result.pending.length);
    setSyncQuestions(result.pending.length > 0 ? { inventoryId, questions: result.pending } : null);
    setSyncNotice(
      t("bambu.syncResult", { created: result.created, updated: result.updated, archived: result.archived, restored: result.restored }) +
        (result.linked > 0 ? " " + t("bambu.linked", { count: result.linked }) : "") +
        (result.pending.length > 0 ? " " + t("bambu.syncPending", { count: result.pending.length }) : "") +
        (result.archiveBlocked ? " " + t("bambu.syncBlocked") : "")
    );
    await load(true);
    await loadConnection();
  }

  async function handleSync(): Promise<void> {
    if (!selectedId) {
      return;
    }
    setSyncing(true);
    setSyncNotice(null);
    try {
      await showSyncResult(selectedId, await apiRequest<BambuSyncSummary>(`/inventories/${selectedId}/bambu-import/sync`, { method: "POST" }));
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : t("bambu.failed"));
      await loadConnection();
    } finally {
      setSyncing(false);
    }
  }

  usePendingSpoolWatch({
    inventoryId: selectedId,
    connection,
    canEdit,
    syncing,
    loadConnection,
    reload: () => void load(true),
    ask: () => void handleSync()
  });

  return { syncing, syncNotice, syncQuestions, setSyncQuestions, showSyncResult, handleSync };
}
