import { useTranslation } from "react-i18next";
import type { PrinterPublic } from "@filapilot/shared";
import type { CameraView } from "../hooks/useCameraView.js";
import { CameraImage } from "./CameraImage.js";
import { CameraSizeControl } from "./CameraSizeControl.js";

const buttonClass = "rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)]";

function CameraIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="size-7 text-[var(--color-text-muted)]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M4 8 H7.5 L9 5.5 H15 L16.5 8 H20 a1 1 0 0 1 1 1 V18 a1 1 0 0 1 -1 1 H4 a1 1 0 0 1 -1 -1 V9 a1 1 0 0 1 1 -1 Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

interface PrinterCameraProps {
  printer: PrinterPublic;
  // Nur der Besitzer des Lagers richtet die Kamera ein
  canConfigure: boolean;
  // Ausgeblendet und Bildgroesse; die Karte fuehrt den Stand, weil sich ihre Spalten danach richten
  view: CameraView;
  onConfigure: () => void;
}

export function PrinterCamera({ printer, canConfigure, view, onConfigure }: PrinterCameraProps): React.JSX.Element | null {
  const { t } = useTranslation();

  if (!printer.hasCamera) {
    // Lokal verbundene Drucker bringen Adresse und Access Code schon mit; einzurichten ist nur bei der Cloud.
    if (!canConfigure || printer.connectionMode !== "CLOUD") {
      return null;
    }
    // Noch nicht eingerichtet: ein Feld dort, wo spaeter das Bild erscheint
    return (
      <div className="mb-2 flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--color-text-muted)] bg-[var(--color-bg)] py-4">
        <CameraIcon />
        <button
          type="button"
          onClick={onConfigure}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {t("printers.camera.setup")}
        </button>
      </div>
    );
  }

  if (view.hidden) {
    return (
      <div className="mb-2">
        <button type="button" onClick={view.toggleHidden} className={buttonClass}>
          {t("printers.camera.show")}
        </button>
      </div>
    );
  }

  return (
    <div className="relative mb-2">
      {/* Nach geaenderter Adresse neu aufbauen, damit kein altes Bild stehen bleibt. Breit regelt die Spalte die Groesse. */}
      <div className={view.size === "small" ? "w-1/2 @4xl:w-full" : "w-full"}>
        <CameraImage key={printer.cameraIpAddress ?? "local"} printerId={printer.id} name={printer.name} />
      </div>
      {/* In der breiten Karte liegt die Groessenwahl im Bild, schmal darunter */}
      <div className="mt-2 flex @4xl:absolute @4xl:right-2 @4xl:bottom-2 @4xl:mt-0">
        <CameraSizeControl size={view.size} onChange={view.setSize} />
      </div>
    </div>
  );
}
