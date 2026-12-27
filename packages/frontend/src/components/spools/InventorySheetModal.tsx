import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import type { SpoolWithRelations } from "@filapilot/shared";
import { buildInventorySheet } from "../../lib/inventorySheet.js";
import { InventorySheet } from "./InventorySheet.js";

interface InventorySheetModalProps {
  // Spulen nach dem Filter der Seite
  spools: readonly SpoolWithRelations[];
  allSpools: readonly SpoolWithRelations[];
  isAll: boolean;
  title: string;
  onClose: () => void;
}

// Vorschau der Inventurliste mit Drucken-Knopf. Haengt direkt an <body>, damit beim Drucken die ganze App ausgeblendet werden kann
// und die Liste ueber mehrere Seiten laeuft (siehe .print-sheet in index.css).
export function InventorySheetModal({ spools, allSpools, isAll, title, onClose }: InventorySheetModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const sheet = useMemo(() => buildInventorySheet(spools, isAll, i18n.language), [spools, isAll, i18n.language]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t("spools.sheet.button")} className="print-sheet fixed inset-0 z-50 overflow-y-auto bg-black/55 p-3 sm:p-6 print:static print:overflow-visible print:bg-white print:p-0">
      {/* Seitenzahlen unten rechts, soweit der Browser das kann */}
      <style>{'@page { margin: 12mm; @bottom-right { content: counter(page) " / " counter(pages); font-size: 9pt; } }'}</style>
      <div className="mx-auto flex max-w-[820px] flex-col gap-3 rounded-xl bg-white p-4 sm:p-6 print:max-w-none print:rounded-none print:p-0">
        <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
          <p className="mr-auto text-sm text-[var(--color-text-secondary)]">{t("spools.sheet.hint")}</p>
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.close")}
          </button>
          <button type="button" onClick={() => window.print()} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: "var(--accent)" }}>
            {t("spools.sheet.print")}
          </button>
        </div>
        <div className="overflow-x-auto print:overflow-visible">
          <div className="min-w-[560px] print:min-w-0">
            <InventorySheet sheet={sheet} title={title} totalCount={allSpools.filter((spool) => !spool.archivedAt).length} today={new Date()} />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
