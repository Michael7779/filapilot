import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrinterPublic } from "@filapilot/shared";
import { CameraImage } from "./CameraImage.js";
import { PrinterCameraModal } from "./PrinterCameraModal.js";

const buttonClass = "text-xs font-medium text-[var(--color-text-secondary)] underline-offset-2 hover:underline";

// "Kamera ausgeblendet" merkt sich der Browser je Drucker; ohne Speicher (privater Modus) bleibt sie sichtbar.
function readHidden(key: string): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeHidden(key: string, hidden: boolean): void {
  try {
    window.localStorage.setItem(key, hidden ? "1" : "0");
  } catch (error) {
    console.warn("Einstellung der Kamera konnte nicht gemerkt werden", error);
  }
}

interface PrinterCameraProps {
  printer: PrinterPublic;
  // Nur der Besitzer des Lagers richtet die Kamera ein
  canConfigure: boolean;
}

export function PrinterCamera({ printer, canConfigure }: PrinterCameraProps): React.JSX.Element | null {
  const { t } = useTranslation();
  const storageKey = `filapilot.camera.hidden.${printer.id}`;
  const [saved, setSaved] = useState<PrinterPublic | null>(null);
  const [hidden, setHidden] = useState(() => readHidden(storageKey));
  const [configuring, setConfiguring] = useState(false);
  const current = saved ?? printer;
  // Wird die Liste neu geladen, gilt wieder deren Stand.
  useEffect(() => setSaved(null), [printer]);
  const close = useCallback(() => setConfiguring(false), []);

  // Lokal verbundene Drucker bringen Adresse und Access Code schon mit; einzurichten ist nur bei der Cloud.
  const setupAllowed = canConfigure && current.connectionMode === "CLOUD";
  if (!current.hasCamera && !setupAllowed) {
    return null;
  }

  function toggle(): void {
    writeHidden(storageKey, !hidden);
    setHidden(!hidden);
  }

  return (
    <div className="mb-2 flex flex-col gap-1">
      {/* Nach geaenderter Adresse neu aufbauen, damit kein altes Bild stehen bleibt */}
      {current.hasCamera && !hidden && <CameraImage key={current.cameraIpAddress ?? "local"} printerId={current.id} name={current.name} />}
      <div className="flex gap-3">
        {current.hasCamera && (
          <button type="button" onClick={toggle} className={buttonClass}>
            {hidden ? t("printers.camera.show") : t("printers.camera.hide")}
          </button>
        )}
        {setupAllowed && (
          <button type="button" onClick={() => setConfiguring(true)} className={buttonClass}>
            {current.hasCamera ? t("printers.camera.settings") : t("printers.camera.setup")}
          </button>
        )}
      </div>
      {configuring && (
        <PrinterCameraModal
          printer={current}
          onClose={close}
          onSaved={(updated) => {
            setSaved(updated);
            close();
          }}
        />
      )}
    </div>
  );
}
