import { useTranslation } from "react-i18next";
import type { PrinterLiveStatus, PrinterPublic } from "@filapilot/shared";
import { useCameraView } from "../hooks/useCameraView.js";
import { AmsSlotsPanel } from "./AmsSlotsPanel.js";
import { CurrentPrintJob } from "./CurrentPrintJob.js";
import { PrinterCamera } from "./PrinterCamera.js";
import { PrinterTelemetry } from "./PrinterTelemetry.js";
import { PrinterJobHistory } from "./PrinterJobHistory.js";

interface PrinterCardProps {
  printer: PrinterPublic;
  status: PrinterLiveStatus | undefined;
  canEdit: boolean;
  // Nur gesetzt, wenn der Nutzer im Lager des Druckers Besitzer ist
  onMove?: () => void;
  onChangeConnection?: () => void;
}

export function PrinterCard({ printer, status, canEdit, onMove, onChangeConnection }: PrinterCardProps): React.JSX.Element {
  const { t } = useTranslation();
  const connected = status?.connected ?? false;
  const camera = useCameraView(printer.id);
  // Grosses Bild: die Karte nimmt die ganze Zeile ein (die Seite liest das Merkmal), breit steht das Bild links daneben
  const large = printer.hasCamera && !camera.hidden && camera.size === "large";

  return (
    <div data-camera-size={large ? "large" : undefined} className="rounded-xl border border-[var(--color-border)] bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <div className="text-sm font-semibold">{printer.name}</div>
          <div className="text-xs text-[var(--color-text-muted)]">
            {printer.ipAddress ?? t("printers.viaCloud")}
          </div>
        </div>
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
      </div>
      {!connected && status?.issue && (
        <p className="mb-2 text-xs text-[var(--color-danger)]">
          {status.issue === "cloud_no_account"
            ? t("printers.issueCloudNoAccount")
            : t("printers.issueCloudRejected")}
        </p>
      )}
      {/* Aufbau bleibt bei jeder Groesse gleich, damit beim Umschalten nichts neu geladen wird */}
      <div className={large ? "lg:grid lg:grid-cols-3 lg:items-start lg:gap-4" : undefined}>
        <div className={large ? "lg:col-span-2" : undefined}>
          <PrinterCamera printer={printer} canConfigure={Boolean(onChangeConnection)} view={camera} />
        </div>
        <div>
          <CurrentPrintJob status={status} />
          <div className="text-xs text-[var(--color-text-muted)]">
            {t("printers.syncMode")}:{" "}
            {printer.syncMode === "LIVE" ? t("printers.syncModeLive") : t("printers.syncModePeriodic")}
          </div>
          <PrinterTelemetry printerId={printer.id} status={status} canControl={canEdit} />
          {printer.inventoryId && (
            <AmsSlotsPanel printerId={printer.id} inventoryId={printer.inventoryId} canEdit={canEdit} liveStatus={status} />
          )}
          {printer.inventoryId && <PrinterJobHistory printerId={printer.id} inventoryId={printer.inventoryId} />}
          {onChangeConnection && (
            <button
              type="button"
              onClick={onChangeConnection}
              className="mt-3 mr-2 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)]"
            >
              {t("printers.changeConnection")}
            </button>
          )}
          {onMove && (
            <button
              type="button"
              onClick={onMove}
              className="mt-3 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)]"
            >
              {t("printers.move")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
