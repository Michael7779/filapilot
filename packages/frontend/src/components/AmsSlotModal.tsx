import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { AmsSlotView, SpoolWithRelations } from "@filapilot/shared";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { ReportedFilament } from "./ReportedFilament.js";

interface AmsSlotModalProps {
  title: string;
  slot: AmsSlotView;
  spools: SpoolWithRelations[];
  // Lager, deren Spulen man in ein Fach legen darf; bei geteilten Druckern steht das Lager an jeder Spule
  editableInventoryIds: string[];
  showInventory: boolean;
  busy: boolean;
  error: string | null;
  onAssign: (spoolId: string) => void;
  onClose: () => void;
}

// Welche Spule liegt in diesem Fach?
export function AmsSlotModal({ title, slot, spools, editableInventoryIds, showInventory, busy, error, onAssign, onClose }: AmsSlotModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  // Spule eines Lagers im Fach, das man nicht bearbeiten darf: ersetzen ja, leeren nein
  const foreign = slot.inventoryId !== undefined && !editableInventoryIds.includes(slot.inventoryId);
  const [spoolId, setSpoolId] = useState(foreign ? "" : (slot.spoolId ?? ""));
  const label = (spool: SpoolWithRelations): string =>
    [`${spool.materialName} ${spool.colorName}`, showInventory ? t("printers.ams.inInventory", { name: spool.inventoryName }) : ""].filter(Boolean).join(" · ");
  const options = sortAlphabetically(spools.filter((spool) => editableInventoryIds.includes(spool.inventoryId)), label, i18n.language);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onAssign(spoolId);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90dvh] w-full max-w-[380px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 className="text-lg font-bold">{title}</h2>
        {(slot.reportedMaterial || slot.reportedColorHex) && (
          <div className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
            <span>{t("printers.ams.reported")}:</span>
            <ReportedFilament material={slot.reportedMaterial} colorHex={slot.reportedColorHex} />
          </div>
        )}
        {slot.remainingPercent !== null && (
          <p className="text-sm text-[var(--color-text-secondary)]">
            {t("printers.ams.remaining", { percent: Math.round(slot.remainingPercent) })}
          </p>
        )}
        {foreign && (
          <p className="text-sm text-[var(--color-text-secondary)]">{t("printers.ams.foreignSpool", { spool: slot.spoolLabel, name: slot.inventoryName })}</p>
        )}
        <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
          {t("printers.ams.spool")}
          <select
            value={spoolId}
            onChange={(event) => setSpoolId(event.target.value)}
            className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-[var(--color-text-primary)]"
          >
            <option value="">{t(foreign ? "printers.ams.pickSpool" : "printers.ams.none")}</option>
            {options.map((spool) => (
              <option key={spool.id} value={spool.id}>
                {label(spool)}
              </option>
            ))}
          </select>
        </label>
        {slot.auto && <p className="text-xs text-[var(--color-text-muted)]">{t("printers.ams.autoHint")}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy || (foreign && !spoolId)}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
