import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrinterLiveStatus, PrinterPublic } from "@filapilot/shared";
import { useCameraView } from "../hooks/useCameraView.js";
import { cardColumnsClass } from "../lib/printerLayout.js";
import { printerMenuItems } from "../lib/printerMenu.js";
import { AmsSlotsPanel } from "./AmsSlotsPanel.js";
import { CurrentPrintJob } from "./CurrentPrintJob.js";
import { PrinterCamera } from "./PrinterCamera.js";
import { PrinterCameraModal } from "./PrinterCameraModal.js";
import { PrinterCardMenu } from "./PrinterCardMenu.js";
import { PrinterTelemetry } from "./PrinterTelemetry.js";
import { PrinterJobHistory } from "./PrinterJobHistory.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";

interface PrinterCardProps {
  printer: PrinterPublic;
  status: PrinterLiveStatus | undefined;
  canEdit: boolean;
  // Gewaehltes Lager ("all" in der Uebersicht); seine Drucke zeigt die Karte
  viewInventoryId?: string;
  // Nur gesetzt, wenn der Nutzer im Lager des Druckers Besitzer ist
  onShare?: () => void;
  onMove?: () => void;
  onChangeConnection?: () => void;
}

// Bei einem Drucker einer verbundenen Installation steht deren Name statt der Adresse, und das Kammerlicht braucht eine eigene Freigabe
function useRemoteCard(printer: PrinterPublic, canEdit: boolean): { canSwitchLight: boolean; origin: string | null } {
  const remote = useInventoryStore((state) => state.remote);
  if (remote) {
    return { canSwitchLight: canEdit && remote.me?.light === true, origin: remote.name };
  }
  return { canSwitchLight: canEdit, origin: printer.ipAddress };
}

export function PrinterCard({ printer, status, canEdit, viewInventoryId, onShare, onMove, onChangeConnection }: PrinterCardProps): React.JSX.Element {
  const { t } = useTranslation();
  const inventoryIds = useMemo(() => [printer.inventoryId, ...printer.sharedInventoryIds], [printer]);
  const connected = status?.connected ?? false;
  const camera = useCameraView(printer.id);
  const { canSwitchLight, origin } = useRemoteCard(printer, canEdit);
  const [saved, setSaved] = useState<PrinterPublic | null>(null);
  const [configuring, setConfiguring] = useState(false);
  const current = saved ?? printer;
  // Wird die Liste neu geladen, gilt wieder deren Stand.
  useEffect(() => setSaved(null), [printer]);
  const closeCameraSettings = useCallback(() => setConfiguring(false), []);

  const canConfigure = Boolean(onChangeConnection);
  const hasImage = current.hasCamera && !camera.hidden;
  // Grosses Bild: die Karte nimmt die ganze Zeile ein (die Seite liest das Merkmal)
  const large = hasImage && camera.size === "large";
  const menu = printerMenuItems({
    hasCamera: current.hasCamera,
    cameraHidden: camera.hidden,
    onHideCamera: camera.toggleHidden,
    // Lokal verbundene Drucker bringen Adresse und Access Code schon mit; einzurichten ist nur bei der Cloud.
    onCameraSettings: canConfigure && current.connectionMode === "CLOUD" ? () => setConfiguring(true) : undefined,
    onChangeConnection,
    onShare,
    onMove
  });
  const telemetry = <PrinterTelemetry printerId={printer.id} status={status} canControl={canSwitchLight} />;

  return (
    <div data-camera-size={large ? "large" : undefined} className="@container rounded-xl border border-[var(--color-border)] bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold">{printer.name}</div>
          <div className="text-xs text-[var(--color-text-muted)]">
            {origin ?? t("printers.viaCloud")} ·{" "}
            <span title={t("printers.syncMode")}>
              {printer.syncMode === "LIVE" ? t("printers.syncModeLive") : t("printers.syncModePeriodic")}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className="rounded-full px-2 py-0.5 text-xs font-medium"
            style={
              connected
                ? { backgroundColor: "var(--color-success)", color: "#fff" }
                : { backgroundColor: "var(--color-bg)", color: "var(--color-text-muted)" }
            }
          >
            {connected ? t("printers.connected") : t("printers.disconnected")}
          </span>
          <PrinterCardMenu label={t("printers.actions", { name: printer.name })} items={menu} />
        </div>
      </div>
      {!connected && status?.issue && (
        <p className="mb-2 text-xs text-[var(--color-danger)]">
          {status.issue === "cloud_no_account"
            ? t("printers.issueCloudNoAccount", { name: printer.inventoryName })
            : t("printers.issueCloudRejected", { name: printer.inventoryName })}
        </p>
      )}
      {/* Aufbau bleibt bei jeder Groesse gleich, damit beim Umschalten nichts neu geladen wird */}
      <div className={cardColumnsClass(camera.size, hasImage)}>
        <div className="min-w-0">
          <PrinterCamera printer={current} canConfigure={canConfigure} view={camera} onConfigure={() => setConfiguring(true)} />
          <CurrentPrintJob status={status} />
          {/* Ohne Bild waere die linke Spalte fast leer - dann stehen die Messwerte dort */}
          {!hasImage && telemetry}
        </div>
        <div className="min-w-0">
          {hasImage && telemetry}
          {printer.inventoryId && (
            <AmsSlotsPanel printerId={printer.id} inventoryIds={inventoryIds} canEdit={canEdit} liveStatus={status} />
          )}
          {printer.inventoryId && (
            <PrinterJobHistory printerId={printer.id} inventoryId={viewInventoryId ?? printer.inventoryId} inventoryIds={inventoryIds} />
          )}
        </div>
      </div>
      {configuring && (
        <PrinterCameraModal
          printer={current}
          onClose={closeCameraSettings}
          onSaved={(updated) => {
            setSaved(updated);
            closeCameraSettings();
          }}
        />
      )}
    </div>
  );
}
