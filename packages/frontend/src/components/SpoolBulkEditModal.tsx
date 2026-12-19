import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MAX_BULK_EDIT_SPOOLS, type BulkEditSpoolsResult, type Manufacturer, type SpoolWithRelations } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { commonDefaultTare, countAffected, EMPTY_BULK_EDIT_VALUES, readBulkEditValues, type BulkEditValues } from "../lib/bulkEditForm.js";
import { knownLocations } from "../lib/spoolFields.js";
import { filterForBulkEdit, NO_BULK_EDIT_FILTER, SpoolBulkEditFilters } from "./SpoolBulkEditFilters.js";
import { SpoolBulkEditList } from "./SpoolBulkEditList.js";
import { SpoolBulkEditValues } from "./SpoolBulkEditValues.js";
import { useTareWeightEnabled } from "../hooks/useTareWeightEnabled.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";
import { SpoolMoveModal } from "./SpoolMoveModal.js";

export interface SpoolBulkEditModalProps {
  inventoryId: string;
  spools: SpoolWithRelations[];
  manufacturers: Manufacturer[];
  onClose: () => void;
  // Nach dem Speichern, damit die Spulenliste neu geladen wird
  onChanged: () => void;
}

const secondary = "rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm font-medium disabled:opacity-60";

// "Mehrere aendern": Spulen auswaehlen (mit Filter), Werte eintragen, in allen ausgewaehlten speichern. Der Dialog bleibt danach
// offen, damit man die naechste Gruppe bearbeiten kann.
export function SpoolBulkEditModal({ inventoryId, spools, manufacturers, onClose, onChanged }: SpoolBulkEditModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState(NO_BULK_EDIT_FILTER);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [values, setValues] = useState<BulkEditValues>(EMPTY_BULK_EDIT_VALUES);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const inventories = useInventoryStore((state) => state.inventories);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      // Liegt der Verschiebe-Dialog darueber, schliesst ESC nur diesen
      if (event.key === "Escape" && !busy && !moving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, moving, onClose]);

  const showTare = useTareWeightEnabled(inventoryId);
  const shown = filterForBulkEdit(spools, filter, showTare);
  const chosen = spools.filter((spool) => selected.has(spool.id));
  const hidden = chosen.length - shown.filter((spool) => selected.has(spool.id)).length;
  const draft = readBulkEditValues(values);
  const affected = countAffected(chosen, draft, values.overwrite);
  const tooMany = chosen.length > MAX_BULK_EDIT_SPOOLS;

  function toggle(spoolId: string): void {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(spoolId)) {
        next.add(spoolId);
      }
      return next;
    });
  }

  async function handleApply(): Promise<void> {
    if (draft.kind !== "ok" || !window.confirm(t("massEdit.confirm", { count: affected }))) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await apiRequest<BulkEditSpoolsResult>("/spools/bulk", {
        method: "PATCH",
        body: JSON.stringify({ inventoryId, spoolIds: chosen.map((spool) => spool.id), changes: draft.changes, overwrite: values.overwrite })
      });
      setMessage(t("massEdit.done", { count: result.updated }));
      setSelected(new Set());
      onChanged();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("massEdit.failed"));
    }
    setBusy(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mass-edit-title"
        className="flex max-h-[90dvh] w-full max-w-[640px] flex-col gap-4 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 id="mass-edit-title" className="text-lg font-bold">
          {t("massEdit.title")}
        </h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("massEdit.intro")}</p>
        <SpoolBulkEditFilters spools={spools} filter={filter} showTare={showTare} onChange={setFilter} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setSelected(new Set([...selected, ...shown.map((spool) => spool.id)]))} className={secondary}>
            {t("massEdit.selectShown", { count: shown.length })}
          </button>
          <button type="button" disabled={selected.size === 0} onClick={() => setSelected(new Set())} className={secondary}>
            {t("massEdit.clear")}
          </button>
          <button type="button" disabled={busy || tooMany || chosen.length === 0} onClick={() => setMoving(true)} className={secondary}>
            {t("spools.move.selected")}
          </button>
        </div>
        {shown.length === 0 ? (
          <p className="text-sm text-[var(--color-text-secondary)]">{t("massEdit.empty")}</p>
        ) : (
          <SpoolBulkEditList spools={shown} selected={selected} showTare={showTare} onToggle={toggle} />
        )}
        <p className="text-sm font-medium">
          {t("massEdit.selected", { count: chosen.length })}
          {hidden > 0 && ` ${t("massEdit.selectedHidden", { count: hidden })}`}
        </p>
        <SpoolBulkEditValues
          values={values}
          locations={knownLocations(spools.map((spool) => spool.location), i18n.language)}
          defaultTare={commonDefaultTare(chosen, manufacturers)}
          showTare={showTare}
          onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
        />
        {draft.kind === "invalid" && <p className="text-sm text-[var(--color-danger)]">{t("massEdit.invalid")}</p>}
        {tooMany && <p className="text-sm text-[var(--color-danger)]">{t("massEdit.tooMany", { count: MAX_BULK_EDIT_SPOOLS })}</p>}
        {draft.kind === "ok" && chosen.length > 0 && <p className="text-sm text-[var(--color-text-secondary)]">{t("massEdit.willChange", { count: affected })}</p>}
        {message && <p className="text-sm font-medium">{message}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={secondary}>
            {t("common.close")}
          </button>
          <button
            type="button"
            disabled={busy || tooMany || affected === 0}
            onClick={() => void handleApply()}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {busy ? t("common.loading") : t("massEdit.apply")}
          </button>
        </div>
      </div>
      {moving && (
        <SpoolMoveModal
          spools={chosen}
          sourceId={inventoryId}
          inventories={inventories}
          onClose={() => setMoving(false)}
          onMoved={(count, name) => {
            setMoving(false);
            setSelected(new Set());
            setMessage(t("spools.move.done", { count, name }));
            onChanged();
          }}
        />
      )}
    </div>
  );
}
