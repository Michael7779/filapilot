import type { BambuSyncDecisions, BambuSyncSummary } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { BambuCloudError, getBambuCloudClient, logBambuFailure } from "./bambuCloudClient.js";
import { getStoredToken, markRejected, markSyncFailed, markSynced } from "./bambuConnectionService.js";
import { parseBambuHits, toAppError } from "./bambuSpoolMapping.js";
import { describeSync, syncInventoryFromCloud, type SyncOptions } from "./bambuSyncService.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { autoAssignAmsSlots } from "./amsAutoAssign.js";
import { logger } from "../logger.js";
import { recordPrintHistory } from "./printHistory.js";
import { getInventoryRow } from "./inventoryService.js";
import { reconnectCloudPrintersInBackground } from "./printerRuntime.js";

// Ein kompletter Abgleich eines Lagers mit der Bambu-Cloud ueber das gemerkte Token (von Hand oder per Zeitplan).
// Bei Fehlern wird der Grund am Lager vermerkt; ein abgelaufenes Token (401) wird geloescht, die Verbindung gilt als abgelaufen.
// "decisions" beantwortet die Rueckfragen eines frueheren Laufs (Cloud-ID -> ungeoeffnete Spule verknuepfen oder null = neu anlegen).
export async function runCloudSync(
  inventoryId: string,
  actor: AuditActor,
  auto: boolean,
  decisions: BambuSyncDecisions = {},
  options: SyncOptions = {}
): Promise<BambuSyncSummary> {
  const stored = await getStoredToken(inventoryId);
  if (!stored) {
    throw new AppError("VALIDATION_ERROR", "Für dieses Lager ist keine Bambu-Verbindung gemerkt.");
  }
  let hits: unknown[];
  try {
    hits = await getBambuCloudClient().listFilaments(stored.region, stored.token);
  } catch (err) {
    logBambuFailure(err);
    if (err instanceof BambuCloudError && err.kind === "unauthorized") {
      // Das Token ist abgelaufen: loeschen und als abgelaufen vermerken, damit sich der Benutzer neu anmeldet.
      await markRejected(inventoryId);
      reconnectCloudPrintersInBackground(inventoryId);
      throw new AppError("VALIDATION_ERROR", "Die gemerkte Bambu-Verbindung ist abgelaufen. Bitte neu anmelden (Aus Bambu-Cloud importieren).");
    }
    const appError = toAppError(err);
    await markSyncFailed(inventoryId, appError.message, auto);
    throw appError;
  }
  const { spools } = parseBambuHits(hits);
  const inventory = await getInventoryRow(inventoryId);
  const summary = await syncInventoryFromCloud(inventoryId, spools, actor, inventory, decisions, options);
  // Scheitert die AMS-Zuordnung, bleibt der Abgleich der Spulen trotzdem gueltig - der Fehler wird protokolliert.
  await autoAssignAmsSlots(inventory, spools, actor).catch((err: unknown) => {
    logger.error("Automatische AMS-Zuordnung fehlgeschlagen", { inventoryId, err: err instanceof Error ? err.message : String(err) });
  });
  // Fertige Drucke nachholen: nur beim Abgleich von Hand (sonst nach jedem Druckende), nach der AMS-Zuordnung; wirft nie.
  if (!auto) {
    await recordPrintHistory(inventoryId, actor);
  }
  const text = describeSync(summary);
  await markSynced(inventoryId, text, auto, summary.pending.length);
  await recordAudit({
    actor,
    action: "EVENT",
    area: "INVENTORY",
    entityId: inventoryId,
    inventory,
    description: `${inventory.name}: ${auto ? "Automatischer Abgleich" : "Abgleich"} mit Bambu-Cloud: ${text}`
  });
  return summary;
}
