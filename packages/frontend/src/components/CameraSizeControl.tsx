import { useTranslation } from "react-i18next";
import { CAMERA_SIZES, type CameraSize } from "../hooks/useCameraView.js";

// Umschalter fuer die Bildgroesse, im Stil der Ansichtsumschalter bei den Spulen. "Groß" macht die Karte ueber alle
// Spalten breit und gibt dem Bild mehr davon - auf dem Handy gibt es nur eine Spalte, dort entfaellt der Knopf.
export function CameraSizeControl({ size, onChange }: { size: CameraSize; onChange: (size: CameraSize) => void }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t("printers.camera.size.label")} className="flex overflow-hidden rounded-lg border border-[var(--color-border)] bg-white">
      {CAMERA_SIZES.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={size === value}
          onClick={() => onChange(value)}
          className={`border-l border-[var(--color-border)] px-3 py-1.5 text-xs font-medium first:border-l-0 ${value === "large" ? "hidden sm:block" : ""}`}
          style={size === value ? { color: "var(--accent)", backgroundColor: "var(--color-accent-bg)" } : { color: "var(--color-text-secondary)" }}
        >
          {t(`printers.camera.size.${value}`)}
        </button>
      ))}
    </div>
  );
}
