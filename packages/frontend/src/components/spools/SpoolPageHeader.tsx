import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BambuConnectionInfo, Manufacturer, SpoolWithRelations } from "@filapilot/shared";
import { PrintFileCheckModal } from "../printFile/PrintFileCheckModal.js";
import { SpoolBulkEdit } from "../SpoolBulkEdit.js";
import { SpoolCleanup } from "../SpoolCleanup.js";
import { useInventoryStore } from "../../stores/useInventoryStore.js";

interface SpoolPageHeaderProps {
  canEdit: boolean;
  connection: BambuConnectionInfo | null;
  syncing: boolean;
  selectedId: string | null;
  isAll: boolean;
  spools: SpoolWithRelations[];
  manufacturers: Manufacturer[];
  handleSync: () => Promise<void>;
  setImportOpen: (open: boolean) => void;
  setSpoolmanImportOpen: (open: boolean) => void;
  setBulkOpen: (open: boolean) => void;
  load: (silent?: boolean) => Promise<void>;
  openCreate: () => void;
  onPrintSheet: () => void;
}

const BUTTON = "rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium disabled:opacity-60";

export function SpoolPageHeader({
  canEdit,
  connection,
  syncing,
  selectedId,
  isAll,
  spools,
  manufacturers,
  handleSync,
  setImportOpen,
  setSpoolmanImportOpen,
  setBulkOpen,
  load,
  openCreate,
  onPrintSheet
}: SpoolPageHeaderProps): React.JSX.Element {
  const { t } = useTranslation();
  const [fileCheckOpen, setFileCheckOpen] = useState(false);
  // Importe und Aufraeumen bleiben beim Besitzer des Lagers
  const own = useInventoryStore((state) => state.remote === null);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="shrink-0 text-lg font-bold">{t("spools.title")}</h2>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {canEdit && connection?.connected && (
          <button type="button" disabled={syncing} onClick={() => void handleSync()} className={BUTTON}>
            {syncing ? t("bambu.syncing") : t("bambu.syncFromCloud")}
          </button>
        )}
        {/* Pruefen und Drucken aendern nichts am Bestand, sie stehen auch Betrachtern offen */}
        <button type="button" onClick={() => setFileCheckOpen(true)} className={BUTTON}>
          {t("spools.fileCheck.button")}
        </button>
        <button type="button" onClick={onPrintSheet} className={BUTTON}>
          {t("spools.sheet.button")}
        </button>
        {canEdit && (
          <>
            {own && (
              <>
                <button type="button" onClick={() => setImportOpen(true)} className={BUTTON}>
                  {t("bambu.open")}
                </button>
                <button type="button" onClick={() => setSpoolmanImportOpen(true)} className={BUTTON}>
                  {t("spoolman.open")}
                </button>
              </>
            )}
            <button type="button" onClick={() => setBulkOpen(true)} className={BUTTON}>
              {t("spools.bulk.open")}
            </button>
            <SpoolBulkEdit inventoryId={selectedId ?? ""} spools={spools} manufacturers={manufacturers} onChanged={() => void load(true)} />
            {own && <SpoolCleanup inventoryId={selectedId ?? ""} onChanged={() => void load(true)} />}
            <button type="button" onClick={openCreate} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: "var(--accent)" }}>
              {t("spools.addSpool")}
            </button>
          </>
        )}
      </div>
      {fileCheckOpen && <PrintFileCheckModal spools={spools} isAll={isAll} onClose={() => setFileCheckOpen(false)} />}
    </div>
  );
}
