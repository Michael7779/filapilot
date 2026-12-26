import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PrinterMenuItem } from "../lib/printerMenu.js";

// Ausklappmenue oben rechts an der Drucker-Karte; schliesst mit ESC, beim Klick daneben und nach der Wahl.
export function PrinterCardMenu({ label, items }: { label: string; items: PrinterMenuItem[] }): React.JSX.Element | null {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    function onPointer(event: PointerEvent): void {
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  if (items.length === 0) {
    return null;
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex size-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-text-secondary)]"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      {open && (
        <div className="absolute top-full right-0 z-20 mt-1 w-max min-w-48 rounded-lg border border-[var(--color-border)] bg-white py-1">
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className="block w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-[var(--color-bg)]"
            >
              {t(item.labelKey)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
