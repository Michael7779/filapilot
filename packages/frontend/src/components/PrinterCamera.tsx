import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrinterPublic } from "@filapilot/shared";
import { CameraImage } from "./CameraImage.js";
import { PrinterCameraModal } from "./PrinterCameraModal.js";

const buttonClass = "rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)]";

function CameraIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="size-7 text-[var(--color-text-muted)]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M4 8 H7.5 L9 5.5 H15 L16.5 8 H20 a1 1 0 0 1 1 1 V18 a1 1 0 0 1 -1 1 H4 a1 1 0 0 1 -1 -1 V9 a1 1 0 0 1 1 -1 Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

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
    <div className="mb-2 flex flex-col gap-2">
      {/* Nach geaenderter Adresse neu aufbauen, damit kein altes Bild stehen bleibt */}
      {current.hasCamera && !hidden && <CameraImage key={current.cameraIpAddress ?? "local"} printerId={current.id} name={current.name} />}
      {current.hasCamera ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={toggle} className={buttonClass}>
            {hidden ? t("printers.camera.show") : t("printers.camera.hide")}
          </button>
          {setupAllowed && (
            <button type="button" onClick={() => setConfiguring(true)} className={buttonClass}>
              {t("printers.camera.settings")}
            </button>
          )}
        </div>
      ) : (
        // Noch nicht eingerichtet: ein Feld dort, wo spaeter das Bild erscheint
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-[var(--color-text-muted)] bg-[var(--color-bg)] py-4">
          <CameraIcon />
          <button
            type="button"
            onClick={() => setConfiguring(true)}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("printers.camera.setup")}
          </button>
        </div>
      )}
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
