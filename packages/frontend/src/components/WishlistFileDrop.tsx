import { useRef, useState, type DragEvent } from "react";
import { useTranslation } from "react-i18next";

interface WishlistFileDropProps {
  accept: string;
  disabled: boolean;
  // Name der zuletzt gewaehlten Datei (leer, solange keine gewaehlt wurde)
  fileName: string | null;
  onFile: (file: File) => void;
  // Andere Beschriftungen als beim Import der Bestellmail
  texts?: { title: string; hint: string; change: string; label: string };
}

// Ablagefeld fuer eine Datei: ziehen und ablegen oder anklicken (oeffnet die Dateiauswahl). Auch per Tastatur erreichbar.
export function WishlistFileDrop({ accept, disabled, fileName, onFile, texts }: WishlistFileDropProps): React.JSX.Element {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleDrop(event: DragEvent<HTMLButtonElement>): void {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !disabled) {
      onFile(file);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className="flex flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-8 text-center disabled:opacity-60"
        style={{ borderColor: dragging ? "var(--accent)" : "var(--color-border)", backgroundColor: dragging ? "var(--color-accent-bg)" : undefined }}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="var(--accent)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 16V4m0 0l-4 4m4-4l4 4" />
          <path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" />
        </svg>
        <span className="text-sm font-medium">{fileName ?? texts?.title ?? t("wishlist.orderImport.dropTitle")}</span>
        <span className="text-xs text-[var(--color-text-muted)]">{fileName ? (texts?.change ?? t("wishlist.orderImport.dropChange")) : (texts?.hint ?? t("wishlist.orderImport.dropHint"))}</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        tabIndex={-1}
        aria-label={texts?.label ?? t("wishlist.orderImport.file")}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Dieselbe Datei soll sich nach einem Fehler erneut waehlen lassen
          event.target.value = "";
          if (file) {
            onFile(file);
          }
        }}
      />
    </>
  );
}
