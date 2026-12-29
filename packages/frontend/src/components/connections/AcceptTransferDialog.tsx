import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AcceptTransferInput, Inventory, TransferPreview, TransferResult } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { Dialog } from "../Dialog.js";
import { Field, inputClass } from "../settings/SettingsParts.js";

const NEW_INVENTORY = "";

function Summary({ preview }: { preview: TransferPreview }): React.JSX.Element {
  const { t } = useTranslation();
  // Fuer Zusatzfelder, die man hier nicht anlegen darf, wandern die Werte in die Notiz
  const fieldsKey = preview.canCreateCustomFields ? "transfer.preview.fields" : "transfer.preview.fieldsAsNote";
  const lines = [
    t("transfer.preview.spools", { count: preview.spoolCount }),
    preview.photoCount > 0 ? t("transfer.preview.photos", { count: preview.photoCount }) : null,
    preview.historyCount > 0 ? t("transfer.preview.history", { count: preview.historyCount }) : null,
    preview.existingSpools > 0 ? t("transfer.preview.existing", { count: preview.existingSpools }) : null,
    preview.returningSpools > 0 ? t("transfer.preview.returning", { count: preview.returningSpools }) : null,
    preview.newManufacturers.length > 0 ? t("transfer.preview.manufacturers", { names: preview.newManufacturers.join(", ") }) : null,
    preview.newMaterials.length > 0 ? t("transfer.preview.materials", { names: preview.newMaterials.join(", ") }) : null,
    preview.newCustomFields.length > 0 ? t(fieldsKey, { names: preview.newCustomFields.join(", ") }) : null
  ].filter((line): line is string => line !== null);
  return (
    <ul className="list-disc pl-5 text-sm text-[var(--color-text-secondary)]">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

interface AcceptTransferDialogProps {
  preview: TransferPreview;
  inventories: Inventory[];
  accept: (input: AcceptTransferInput, progress: (text: string) => void) => Promise<{ result: TransferResult; failedPhotos: number }>;
  onClose: () => void;
  onDone: () => void;
}

// Vor dem Einspielen: was kommt, wohin soll es, und am Ende das Ergebnis
export function AcceptTransferDialog({ preview, inventories, accept, onClose, onDone }: AcceptTransferDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const [target, setTarget] = useState(NEW_INVENTORY);
  const [newName, setNewName] = useState(preview.inventoryName ?? "");
  const [takePrinters, setTakePrinters] = useState(preview.printers.length > 0);
  const [progress, setProgress] = useState<string | null>(null);
  const [done, setDone] = useState<{ result: TransferResult; failedPhotos: number } | null>(null);
  const writable = inventories.filter((inventory) => (takePrinters ? inventory.role === "OWNER" : inventory.role !== "VIEWER"));
  // Passt das gewaehlte Lager nicht mehr (Drucker dazugenommen), gilt wieder "neues Lager"
  const chosen = writable.some((inventory) => inventory.id === target) ? target : NEW_INVENTORY;

  const submit = (): Promise<void> =>
    run(async () => {
      const input: AcceptTransferInput = {
        target: chosen ? { inventoryId: chosen } : { newInventoryName: newName.trim() },
        takePrinters
      };
      setDone(await accept(input, setProgress));
      onDone();
    });

  if (done) {
    return (
      <Dialog title={t("transfer.doneTitle")} onClose={onClose}>
        <p className="text-sm">{t("transfer.done", { count: done.result.imported })}</p>
        {done.result.skipped > 0 && <p className="text-sm">{t("transfer.doneSkipped", { count: done.result.skipped })}</p>}
        {done.result.printers > 0 && <p className="text-sm">{t("transfer.donePrinters", { count: done.result.printers })}</p>}
        {done.failedPhotos > 0 && <p className="text-sm text-[var(--color-danger)]">{t("transfer.failedPhotos", { count: done.failedPhotos })}</p>}
      </Dialog>
    );
  }

  return (
    <Dialog
      title={t("transfer.acceptTitle", { name: preview.sourceName })}
      onClose={onClose}
      error={error}
      submit={{ label: t("transfer.accept"), disabled: busy || (!chosen && !newName.trim()), onSubmit: () => void submit() }}
      wide
    >
      {preview.alreadyImported && <p className="text-sm text-[var(--color-warning)]">{t("transfer.alreadyImported")}</p>}
      <Summary preview={preview} />
      {preview.printers.length > 0 && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={takePrinters} onChange={(event) => setTakePrinters(event.target.checked)} />
          {t("transfer.takePrinters", { names: preview.printers.map((printer) => printer.name).join(", ") })}
        </label>
      )}
      <Field label={t("transfer.target")}>
        <select value={chosen} onChange={(event) => setTarget(event.target.value)} className={inputClass}>
          <option value={NEW_INVENTORY}>{t("transfer.newInventory")}</option>
          {sortAlphabetically(writable, (inventory) => inventory.name, i18n.language).map((inventory) => (
            <option key={inventory.id} value={inventory.id}>
              {inventory.name}
            </option>
          ))}
        </select>
      </Field>
      {!chosen && (
        <Field label={t("transfer.newInventoryName")}>
          <input type="text" value={newName} maxLength={60} onChange={(event) => setNewName(event.target.value)} className={inputClass} />
        </Field>
      )}
      {busy && <p className="text-sm text-[var(--color-text-muted)]">{progress ?? t("transfer.working")}</p>}
    </Dialog>
  );
}
