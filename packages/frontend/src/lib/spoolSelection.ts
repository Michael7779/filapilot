import type { SpoolWithRelations } from "@filapilot/shared";

export interface SelectionSummary {
  chosen: SpoolWithRelations[];
  // Markiert, aber in der gezeigten Tabelle gerade nicht zu sehen (Filter, anderer Tab, andere Seite)
  hidden: number;
  openable: SpoolWithRelations[];
  archivable: SpoolWithRelations[];
  restorable: SpoolWithRelations[];
}

export function setIds(selected: ReadonlySet<string>, ids: readonly string[], checked: boolean): Set<string> {
  const next = new Set(selected);
  for (const id of ids) {
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
  }
  return next;
}

// Markierungen von Spulen, die es hier nicht (mehr) gibt, zaehlen nicht.
export function summarizeSelection(spools: readonly SpoolWithRelations[], selected: ReadonlySet<string>, shownIds: readonly string[]): SelectionSummary {
  const chosen = spools.filter((spool) => selected.has(spool.id));
  const shown = new Set(shownIds);
  return {
    chosen,
    hidden: chosen.filter((spool) => !shown.has(spool.id)).length,
    openable: chosen.filter((spool) => !spool.openedAt),
    archivable: chosen.filter((spool) => !spool.archivedAt),
    restorable: chosen.filter((spool) => spool.archivedAt && spool.archiveReason !== "TRANSFERRED")
  };
}
