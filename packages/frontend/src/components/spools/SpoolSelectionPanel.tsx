import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BulkEditSpoolsResult, BulkSpoolStateAction, Manufacturer, SpoolWithRelations } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../../lib/api.js";
import { addSpoolToWishlist, wishlistCandidates } from "../../lib/spoolWishlist.js";
import { summarizeSelection, type SelectionSummary } from "../../lib/spoolSelection.js";
import { useInventoryStore } from "../../stores/useInventoryStore.js";
import { SpoolMoveModal } from "../SpoolMoveModal.js";
import { BulkDetailsModal } from "./BulkDetailsModal.js";
import { BulkNoteModal } from "./BulkNoteModal.js";
import { SpoolSelectionBar } from "./SpoolSelectionBar.js";

interface SpoolSelectionPanelProps {
  inventoryId: string;
  spools: readonly SpoolWithRelations[];
  // Spulen nach Filter (alle Seiten) und die gerade in der Tabelle gezeigten
  filtered: readonly SpoolWithRelations[];
  shown: readonly SpoolWithRelations[];
  selected: ReadonlySet<string>;
  setSelected: (next: ReadonlySet<string>) => void;
  manufacturers: readonly Manufacturer[];
  locations: string[];
  wishlistedIds: ReadonlySet<string>;
  // Hinweis auf der Seite; danach wird die Liste neu geladen
  onDone: (message: string) => void;
  reloadWishlist: () => Promise<unknown>;
}

const STATE_SPOOLS = { markOpened: "openable", archive: "archivable", unarchive: "restorable" } as const satisfies Record<BulkSpoolStateAction, keyof SelectionSummary>;

// Die Leiste der Sammelaktionen samt ihren Dialogen.
export function SpoolSelectionPanel(props: SpoolSelectionPanelProps): React.JSX.Element {
  const { inventoryId, spools, filtered, shown, selected, setSelected, onDone } = props;
  const { t } = useTranslation();
  const inventories = useInventoryStore((state) => state.inventories);
  const [dialog, setDialog] = useState<"move" | "note" | "details" | null>(null);
  const [busy, setBusy] = useState(false);
  const summary = summarizeSelection(spools, selected, shown.map((spool) => spool.id));
  const chosenIds = summary.chosen.map((spool) => spool.id);
  const close = (): void => setDialog(null);

  function finish(message: string): void {
    close();
    setSelected(new Set());
    onDone(message);
  }

  async function run(work: () => Promise<string>): Promise<void> {
    setBusy(true);
    try {
      finish(await work());
    } catch (err) {
      onDone(err instanceof ApiRequestError ? err.message : t("massEdit.failed"));
    }
    setBusy(false);
  }

  function changeState(action: BulkSpoolStateAction): void {
    const count = summary[STATE_SPOOLS[action]].length;
    if (!window.confirm(t(`spools.select.confirm.${action}`, { count }))) {
      return;
    }
    void run(async () => {
      const result = await apiRequest<BulkEditSpoolsResult>("/spools/bulk/state", { method: "POST", body: JSON.stringify({ inventoryId, spoolIds: chosenIds, action }) });
      return t("massEdit.done", { count: result.updated });
    });
  }

  function addToWishlist(): void {
    const wanted = wishlistCandidates(summary.chosen, props.wishlistedIds);
    if (wanted.length === 0) {
      onDone(t("spools.select.wishNone"));
      return;
    }
    if (!window.confirm(t("spools.select.wishConfirm", { count: wanted.length }))) {
      return;
    }
    void run(async () => {
      // Nacheinander, damit bei einem Fehler klar ist, was schon auf der Liste steht
      try {
        for (const spool of wanted) {
          await addSpoolToWishlist(spool);
        }
      } finally {
        await props.reloadWishlist();
      }
      return t("spools.select.wishDone", { count: wanted.length });
    });
  }

  return (
    <>
      <SpoolSelectionBar
        summary={summary}
        filteredCount={filtered.length}
        busy={busy}
        onSelectFiltered={() => setSelected(new Set([...selected, ...filtered.map((spool) => spool.id)]))}
        onClear={() => setSelected(new Set())}
        onMove={() => setDialog("move")}
        onNote={() => setDialog("note")}
        onDetails={() => setDialog("details")}
        onWishlist={addToWishlist}
        onState={changeState}
      />
      {dialog === "move" && (
        <SpoolMoveModal spools={summary.chosen} sourceId={inventoryId} inventories={inventories} onClose={close} onMoved={(count, name) => finish(t("spools.move.done", { count, name }))} />
      )}
      {dialog === "note" && (
        <BulkNoteModal inventoryId={inventoryId} spools={summary.chosen} onClose={close} onSaved={(count) => finish(t("massEdit.done", { count }))} />
      )}
      {dialog === "details" && (
        <BulkDetailsModal
          inventoryId={inventoryId}
          spools={summary.chosen}
          manufacturers={props.manufacturers}
          locations={props.locations}
          onClose={close}
          onSaved={(count) => finish(t("massEdit.done", { count }))}
        />
      )}
    </>
  );
}
