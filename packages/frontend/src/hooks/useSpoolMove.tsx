import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SpoolWithRelations } from "@filapilot/shared";
import { SpoolMoveModal } from "../components/SpoolMoveModal.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";

// "In anderes Lager" aus dem Menue einer Spule: merkt sich die Spule und zeigt den Dialog dazu.
export function useSpoolMove(onDone: (message: string) => void): { open: (spool: SpoolWithRelations) => void; dialog: React.JSX.Element | null } {
  const { t } = useTranslation();
  const [spool, setSpool] = useState<SpoolWithRelations | null>(null);
  const inventories = useInventoryStore((state) => state.inventories);
  const dialog =
    spool?.inventoryId ? (
      <SpoolMoveModal
        spools={[spool]}
        sourceId={spool.inventoryId}
        inventories={inventories}
        onClose={() => setSpool(null)}
        onMoved={(count, name) => {
          setSpool(null);
          onDone(t("spools.move.done", { count, name }));
        }}
      />
    ) : null;
  return { open: setSpool, dialog };
}
