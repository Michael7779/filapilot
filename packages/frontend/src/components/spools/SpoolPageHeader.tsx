import { useTranslation } from "react-i18next";
import type { BambuConnectionInfo, Manufacturer, SpoolWithRelations } from "@filapilot/shared";
import { SpoolBulkEdit } from "../SpoolBulkEdit.js";
import { SpoolCleanup } from "../SpoolCleanup.js";
import { useInventoryStore } from "../../stores/useInventoryStore.js";

interface SpoolPageHeaderProps {
  canEdit: boolean;
  connection: BambuConnectionInfo | null;
  syncing: boolean;
  selectedId: string | null;
  spools: SpoolWithRelations[];
  manufacturers: Manufacturer[];
  handleSync: () => Promise<void>;
  setImportOpen: (open: boolean) => void;
  setSpoolmanImportOpen: (open: boolean) => void;
  setBulkOpen: (open: boolean) => void;
  load: (silent?: boolean) => Promise<void>;
  openCreate: () => void;
}

export function SpoolPageHeader({
  canEdit,
  connection,
  syncing,
  selectedId,
  spools,
  manufacturers,
  handleSync,
  setImportOpen,
  setSpoolmanImportOpen,
  setBulkOpen,
  load,
  openCreate
}: SpoolPageHeaderProps): React.JSX.Element {
  const { t } = useTranslation();
  // Importe und Aufraeumen bleiben beim Besitzer des Lagers
  const own = useInventoryStore((state) => state.remote === null);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="text-lg font-bold">{t("spools.title")}</h2>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          {connection?.connected && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync()}
              className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium disabled:opacity-60"
            >
              {syncing ? t("bambu.syncing") : t("bambu.syncFromCloud")}
            </button>
          )}
          {own && (
            <>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
          >
            {t("bambu.open")}
          </button>
          <button
            type="button"
            onClick={() => setSpoolmanImportOpen(true)}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
          >
            {t("spoolman.open")}
          </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
          >
            {t("spools.bulk.open")}
          </button>
          <SpoolBulkEdit inventoryId={selectedId ?? ""} spools={spools} manufacturers={manufacturers} onChanged={() => void load(true)} />
          {own && <SpoolCleanup inventoryId={selectedId ?? ""} onChanged={() => void load(true)} />}
          <button
            type="button"
            onClick={openCreate}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("spools.addSpool")}
          </button>
        </div>
      )}
    </div>
  );
}
