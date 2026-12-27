import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Manufacturer, SpoolWithRelations } from "@filapilot/shared";
import { useTareWeightEnabled } from "../../hooks/useTareWeightEnabled.js";
import { commonDefaultTare, countAffected, EMPTY_BULK_EDIT_VALUES, readBulkEditValues } from "../../lib/bulkEditForm.js";
import { SpoolBulkEditValues } from "../SpoolBulkEditValues.js";
import { BulkDialog } from "./BulkDialog.js";

interface BulkDetailsModalProps {
  inventoryId: string;
  spools: readonly SpoolWithRelations[];
  manufacturers: readonly Manufacturer[];
  locations: string[];
  onClose: () => void;
  onSaved: (updated: number) => void;
}

// Lagerort, Kaufpreis, Kaufdatum und Leergewicht der markierten Spulen.
export function BulkDetailsModal({ inventoryId, spools, manufacturers, locations, onClose, onSaved }: BulkDetailsModalProps): React.JSX.Element {
  const { t } = useTranslation();
  const [values, setValues] = useState(EMPTY_BULK_EDIT_VALUES);
  const showTare = useTareWeightEnabled(inventoryId);
  const draft = readBulkEditValues(values);
  return (
    <BulkDialog
      title={t("spools.select.detailsTitle", { count: spools.length })}
      inventoryId={inventoryId}
      spoolIds={spools.map((spool) => spool.id)}
      changes={draft.kind === "ok" ? draft.changes : null}
      overwrite={values.overwrite}
      affected={countAffected(spools, draft, values.overwrite)}
      onClose={onClose}
      onSaved={onSaved}
    >
      <SpoolBulkEditValues
        values={values}
        locations={locations}
        defaultTare={commonDefaultTare(spools, manufacturers)}
        showTare={showTare}
        onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
      />
      {draft.kind === "invalid" && <p className="text-sm text-[var(--color-danger)]">{t("massEdit.invalid")}</p>}
    </BulkDialog>
  );
}
