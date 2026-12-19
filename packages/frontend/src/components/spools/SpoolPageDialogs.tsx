import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import type { SpoolPriceSuggestion, SpoolWithRelations } from "@filapilot/shared";
import type { useSpoolPageData } from "../../hooks/useSpoolPageData.js";
import type { useSpoolSync } from "../../hooks/useSpoolSync.js";
import { BambuImportModal } from "../BambuImportModal.js";
import { BambuSyncQuestionsModal } from "../BambuSyncQuestionsModal.js";
import { BulkSpoolModal } from "../BulkSpoolModal.js";
import { SpoolDryingModal } from "../SpoolDryingModal.js";
import { SpoolFormModal } from "../SpoolFormModal.js";
import { SpoolHistoryModal } from "../SpoolHistoryModal.js";
import { SpoolLabelModal } from "../SpoolLabelModal.js";
import { SpoolWeighModal } from "../SpoolWeighModal.js";
import { SpoolmanImportModal } from "../SpoolmanImportModal.js";

type PageData = ReturnType<typeof useSpoolPageData>;
type SyncState = ReturnType<typeof useSpoolSync>;
type FormProps = ComponentProps<typeof SpoolFormModal>;

// Alle Dialoge der Spulenseite an einer Stelle; welcher offen ist, bestimmt die Seite.
interface SpoolPageDialogsProps {
  data: PageData;
  sync: SyncState;
  selectedId: string | null;
  inventory: { name: string } | null | undefined;
  isOwner: boolean;
  editableInventories: ComponentProps<typeof BulkSpoolModal>["inventories"];
  locations: string[];
  bulkOpen: boolean;
  setBulkOpen: (open: boolean) => void;
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  editingSpool: SpoolWithRelations | null;
  handleSubmitSpool: FormProps["onSubmit"];
  importOpen: boolean;
  setImportOpen: (open: boolean) => void;
  spoolmanImportOpen: boolean;
  setSpoolmanImportOpen: (open: boolean) => void;
  labelSpool: SpoolWithRelations | null;
  setLabelSpool: (spool: SpoolWithRelations | null) => void;
  historySpool: SpoolWithRelations | null;
  setHistorySpool: (spool: SpoolWithRelations | null) => void;
  dryingSpool: SpoolWithRelations | null;
  setDryingSpool: (spool: SpoolWithRelations | null) => void;
  weighSpool: SpoolWithRelations | null;
  setWeighSpool: (spool: SpoolWithRelations | null) => void;
  setActionNotice: (notice: string | null) => void;
}

export function SpoolPageDialogs(props: SpoolPageDialogsProps): React.JSX.Element {
  const { t } = useTranslation();
  const { data, sync, selectedId, inventory, isOwner, editableInventories, locations } = props;
  const { bulkOpen, setBulkOpen, modalOpen, setModalOpen, editingSpool, handleSubmitSpool, importOpen, setImportOpen } = props;
  const { spoolmanImportOpen, setSpoolmanImportOpen, labelSpool, setLabelSpool, historySpool, setHistorySpool } = props;
  const { dryingSpool, setDryingSpool, weighSpool, setWeighSpool, setActionNotice } = props;
  const { materials, manufacturers, customFieldDefinitions, photoUploadEnabled, defaultManufacturerId, load, loadConnection } = data;
  const { handleCreateMaterial, handleCreateManufacturer, spools } = data;
  const priceSuggestions: SpoolPriceSuggestion[] = data.priceSuggestions;
  const { syncQuestions, setSyncQuestions, showSyncResult } = sync;
  const ownedMaterialIds = new Set(spools.map((spool) => spool.materialId));
  return (
    <>
      {bulkOpen && (
        <BulkSpoolModal
          materials={materials}
          manufacturers={manufacturers}
          inventories={editableInventories}
          defaultInventoryId={selectedId ?? ""}
          defaultManufacturerId={defaultManufacturerId}
          priceSuggestions={priceSuggestions}
          locations={locations}
          ownedMaterialIds={ownedMaterialIds}
          onClose={() => setBulkOpen(false)}
          onCreated={(count) => {
            setBulkOpen(false);
            setActionNotice(t("spools.bulk.created", { count }));
            void load(true);
          }}
        />
      )}

      {modalOpen && (
        <SpoolFormModal
          materials={materials}
          manufacturers={manufacturers}
          customFieldDefinitions={customFieldDefinitions}
          initialSpool={editingSpool}
          onClose={() => setModalOpen(false)}
          onCreateMaterial={handleCreateMaterial}
          onCreateManufacturer={handleCreateManufacturer}
          photoUploadEnabled={photoUploadEnabled}
          inventories={editableInventories}
          defaultInventoryId={selectedId ?? ""}
          defaultManufacturerId={defaultManufacturerId}
          priceSuggestions={priceSuggestions}
          locations={locations}
          onSubmit={handleSubmitSpool}
        />
      )}

      {syncQuestions && (
        <BambuSyncQuestionsModal
          inventoryId={syncQuestions.inventoryId}
          questions={syncQuestions.questions}
          onLater={() => setSyncQuestions(null)}
          onDone={(result) => void showSyncResult(syncQuestions.inventoryId, result)}
        />
      )}

      {importOpen && selectedId && inventory && (
        <BambuImportModal
          inventoryId={selectedId}
          inventoryName={inventory.name}
          isOwner={isOwner}
          onConnectionChanged={() => void loadConnection()}
          onClose={() => setImportOpen(false)}
          onImported={() => void load(true)}
        />
      )}

      {spoolmanImportOpen && selectedId && inventory && (
        <SpoolmanImportModal
          inventoryId={selectedId}
          inventoryName={inventory.name}
          onClose={() => setSpoolmanImportOpen(false)}
          onImported={() => void load(true)}
        />
      )}

      {labelSpool && <SpoolLabelModal spool={labelSpool} onClose={() => setLabelSpool(null)} />}
      {historySpool && <SpoolHistoryModal spool={historySpool} onClose={() => setHistorySpool(null)} />}
      {dryingSpool && (
        <SpoolDryingModal
          spool={dryingSpool}
          onClose={() => setDryingSpool(null)}
          onLogged={() => setActionNotice(t("spools.drying.logged"))}
        />
      )}
      {weighSpool && (
        <SpoolWeighModal
          spool={weighSpool}
          onClose={() => setWeighSpool(null)}
          onWeighed={() => {
            setActionNotice(t("spools.weigh.logged"));
            void load(true);
          }}
        />
      )}
    </>
  );
}
