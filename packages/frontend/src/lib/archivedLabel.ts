import type { SpoolWithRelations } from "@filapilot/shared";

// Bezeichnung einer archivierten Spule nach dem Grund
export function archivedLabelKey(reason: SpoolWithRelations["archiveReason"]): string {
  if (reason === "TRANSFERRED") {
    return "spools.archivedTransferred";
  }
  return reason === "CLOUD_REMOVED" ? "spools.archivedCloud" : "spools.archived";
}
