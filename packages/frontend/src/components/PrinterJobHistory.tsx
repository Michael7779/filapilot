import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrintJobListResult } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { getSocket } from "../lib/socket.js";
import { groupPrintJobs, type PrintGroup } from "../lib/groupPrintJobs.js";
import { PrintGroupList } from "./PrintGroupList.js";

const SHOWN_PRINTS = 5;
// Mehr als 5, weil ein mehrfarbiger Druck aus mehreren Eintraegen besteht.
const FETCHED_ENTRIES = 50;

interface PrinterJobHistoryProps {
  printerId: string;
  // Lager, dessen Drucke gezeigt werden ("all" in der Uebersicht), und alle Lager des Druckers, deren Meldungen neu laden
  inventoryId: string;
  inventoryIds: string[];
}

function concernsInventory(change: unknown, inventoryIds: string[]): boolean {
  return typeof change === "object" && change !== null && "inventoryId" in change && typeof change.inventoryId === "string" && inventoryIds.includes(change.inventoryId);
}

// Die letzten erfassten Drucke eines Druckers; laedt neu, wenn der Server neue meldet.
export function PrinterJobHistory({ printerId, inventoryId, inventoryIds }: PrinterJobHistoryProps): React.JSX.Element {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<PrintGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await apiRequest<PrintJobListResult>(
        `/print-jobs?inventoryId=${inventoryId}&printerId=${printerId}&limit=${FETCHED_ENTRIES}`
      );
      setGroups(groupPrintJobs(result.jobs).slice(0, SHOWN_PRINTS));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("stats.jobs.loadFailed"));
    }
  }, [printerId, inventoryId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    function reload(): void {
      void load();
    }
    function handleChanged(change: unknown): void {
      if (concernsInventory(change, inventoryIds)) {
        reload();
      }
    }
    socket.on("printjobs:changed", handleChanged);
    socket.on("connect", reload);
    return () => {
      socket.off("printjobs:changed", handleChanged);
      socket.off("connect", reload);
    };
  }, [load, inventoryIds]);

  return (
    <div className="mt-3 border-t border-[var(--color-border)] pt-3">
      <h3 className="mb-1 text-xs font-semibold">{t("printers.job.history")}</h3>
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
      {!groups && !error && <p className="text-xs text-[var(--color-text-muted)]">{t("common.loading")}</p>}
      {groups && <PrintGroupList groups={groups} />}
    </div>
  );
}
