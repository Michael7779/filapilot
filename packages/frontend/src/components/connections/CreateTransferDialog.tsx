import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CreateTransferInput, Inventory, PeerConnectionView, PrinterPublic, SpoolWithRelations, TransferView } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { apiRequest } from "../../lib/api.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { Dialog } from "../Dialog.js";
import { Field, inputClass } from "../settings/SettingsParts.js";

const FILE = "";
const spoolTitle = (spool: SpoolWithRelations): string => `${spool.manufacturerName} ${spool.materialName} ${spool.colorName} (${Math.round(spool.remainingWeightG)} g)`;

function toggled(set: ReadonlySet<string>, id: string, checked: boolean): Set<string> {
  const next = new Set(set);
  if (checked) {
    next.add(id);
  } else {
    next.delete(id);
  }
  return next;
}

interface CheckListProps {
  entries: { id: string; label: string }[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}

function CheckList({ entries, selected, onChange }: CheckListProps): React.JSX.Element {
  return (
    <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-lg border border-[var(--color-border)] p-2">
      {entries.map((entry) => (
        <label key={entry.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={selected.has(entry.id)} onChange={(event) => onChange(toggled(selected, entry.id, event.target.checked))} />
          <span className="min-w-0 truncate">{entry.label}</span>
        </label>
      ))}
    </div>
  );
}

interface CreateTransferDialogProps {
  inventories: Inventory[];
  connections: PeerConnectionView[];
  onClose: () => void;
  onDone: (transfer: TransferView) => void;
}

// Spulen oder ein ganzes Lager zum Verschieben vorbereiten
export function CreateTransferDialog({ inventories, connections, onClose, onDone }: CreateTransferDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const movable = sortAlphabetically(inventories.filter((inventory) => inventory.role !== "VIEWER"), (inventory) => inventory.name, i18n.language);
  const [inventoryId, setInventoryId] = useState(movable[0]?.id ?? "");
  const owner = movable.find((inventory) => inventory.id === inventoryId)?.role === "OWNER";
  const [wantsWhole, setWhole] = useState(true);
  // Ein ganzes Lager und Drucker gibt nur der Besitzer ab
  const whole = wantsWhole && owner;
  const [connectionId, setConnectionId] = useState(FILE);
  const [history, setHistory] = useState(false);
  const [sameBambuAccount, setSameBambuAccount] = useState(false);
  const [spools, setSpools] = useState<SpoolWithRelations[]>([]);
  const [printers, setPrinters] = useState<PrinterPublic[]>([]);
  const [spoolIds, setSpoolIds] = useState<ReadonlySet<string>>(new Set());
  const [printerIds, setPrinterIds] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    setSpoolIds(new Set());
    setPrinterIds(new Set());
    if (!inventoryId) {
      return;
    }
    void run(async () => {
      const [loadedSpools, loadedPrinters] = await Promise.all([
        apiRequest<SpoolWithRelations[]>(`/spools?inventoryId=${inventoryId}`),
        apiRequest<PrinterPublic[]>("/printers")
      ]);
      setSpools(loadedSpools);
      setPrinters(loadedPrinters.filter((printer) => printer.inventoryId === inventoryId));
    });
    // nur beim Lagerwechsel neu laden
  }, [inventoryId]);

  const nothingChosen = !whole && spoolIds.size === 0 && printerIds.size === 0;

  const submit = (): Promise<void> =>
    run(async () => {
      const input: CreateTransferInput = {
        inventoryId,
        spoolIds: whole ? null : [...spoolIds],
        connectionId: connectionId || null,
        history,
        sameBambuAccount,
        printerIds: owner ? [...printerIds] : []
      };
      const transfer = await apiRequest<TransferView>("/transfers", { method: "POST", body: JSON.stringify(input) });
      onDone(transfer);
      onClose();
    });

  return (
    <Dialog
      title={t("transfer.createTitle")}
      onClose={onClose}
      error={error}
      submit={{ label: t("transfer.create"), disabled: busy || !inventoryId || nothingChosen, onSubmit: () => void submit() }}
      wide
    >
      <p className="text-sm text-[var(--color-text-secondary)]">{t("transfer.createHint")}</p>
      <Field label={t("transfer.from")}>
        <select value={inventoryId} onChange={(event) => setInventoryId(event.target.value)} className={inputClass}>
          {movable.map((inventory) => (
            <option key={inventory.id} value={inventory.id}>
              {inventory.name}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name="transfer-scope" checked={whole} disabled={!owner} onChange={() => setWhole(true)} />
        {t("transfer.whole")}
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name="transfer-scope" checked={!whole} onChange={() => setWhole(false)} />
        {t("transfer.selected", { count: spoolIds.size })}
      </label>
      {!whole && (
        <CheckList
          entries={sortAlphabetically(spools.map((spool) => ({ id: spool.id, label: spoolTitle(spool) })), (entry) => entry.label, i18n.language)}
          selected={spoolIds}
          onChange={setSpoolIds}
        />
      )}
      {owner && printers.length > 0 && (
        <>
          <p className="text-sm font-medium">{t("transfer.printers")}</p>
          <CheckList entries={printers.map((printer) => ({ id: printer.id, label: printer.name }))} selected={printerIds} onChange={setPrinterIds} />
        </>
      )}
      <Field label={t("transfer.way")}>
        <select value={connectionId} onChange={(event) => setConnectionId(event.target.value)} className={inputClass}>
          <option value={FILE}>{t("transfer.wayFile")}</option>
          {sortAlphabetically(connections, (connection) => connection.name, i18n.language).map((connection) => (
            <option key={connection.id} value={connection.id}>
              {t("transfer.wayConnection", { name: connection.name })}
            </option>
          ))}
        </select>
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} />
        {t("transfer.history")}
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5" checked={sameBambuAccount} onChange={(event) => setSameBambuAccount(event.target.checked)} />
        {t("transfer.sameBambuAccount")}
      </label>
    </Dialog>
  );
}
