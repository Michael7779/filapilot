import { useTranslation } from "react-i18next";
import type { AmsSlotView } from "@filapilot/shared";
import { amsSlotCode, readableTextColor } from "../lib/amsDisplay.js";

interface AmsSlotTileProps {
  slot: AmsSlotView;
  // Aus diesem Fach ist gerade Filament geladen
  loaded: boolean;
  // Dieses Fach wird gerade geladen, entladen oder gewechselt
  pending: boolean;
  // Angetippt (der Dialog zu diesem Fach ist offen)
  selected: boolean;
  // Die zugeordnete Spule passt nicht zum gemeldeten Material
  mismatch: boolean;
  onSelect?: ((slotIndex: number) => void) | undefined;
}

// Ein Fach wie in der Bambu-App: Kuerzel, zugeordnete Spule, Fuellstand und eine Rolle in der gemeldeten Farbe.
export function AmsSlotTile({ slot, loaded, pending, selected, mismatch, onSelect }: AmsSlotTileProps): React.JSX.Element {
  const { t } = useTranslation();
  const code = amsSlotCode(slot.slotIndex);
  const color = slot.reportedColorHex;
  // Fremde Faecher eines geteilten Druckers: man sieht nur, dass dort etwas liegt
  const occupied = slot.occupied === true;
  const spool = occupied ? t("printers.ams.occupied") : (slot.spoolLabel ?? t("printers.ams.none"));
  const percent = slot.remainingPercent === null ? null : Math.round(slot.remainingPercent);

  // Wie in Bambu Studio heisst der gruene Rahmen nur "ausgewaehlt"; geladen zeigt der Weg zur Duese.
  let frame = slot.reportedMaterial ? "border border-black/20" : "border border-dashed border-[var(--color-text-muted)]";
  if (selected) {
    frame = "border-[3px] border-[var(--color-ams-active)]";
  }

  let spoolTone = slot.spoolLabel ? "text-[var(--color-text-primary)]" : "text-[var(--color-text-muted)]";
  if (mismatch) {
    spoolTone = "rounded bg-[var(--color-warning-bg)] font-semibold text-[var(--color-warning)]";
  }

  const content = (
    <>
      <span
        data-loaded-code={loaded}
        className={`rounded-full border px-1.5 text-[10px] font-semibold ${
          loaded
            ? "border-[var(--color-ams-active-text)] bg-[var(--color-ams-active-text)] text-white"
            : "border-[var(--color-border)] bg-white text-[var(--color-text-secondary)]"
        }`}
      >
        {code}
      </span>
      <span
        className={`line-clamp-3 flex h-10 w-full items-center justify-center text-center text-[10px] leading-tight break-words hyphens-auto ${spoolTone}`}
      >
        {spool}
      </span>
      {/* Nur bei geteilten Druckern (dann bei jedem Fach, damit die Rollen auf einer Hoehe bleiben) */}
      {slot.inventoryName !== undefined && (
        <span data-inventory-line className="h-3 w-full truncate text-center text-[9px] leading-3 text-[var(--color-text-muted)]">
          {slot.inventoryName}
        </span>
      )}
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
        {percent !== null && (
          <span
            className="block h-full rounded-full border border-black/20"
            style={{ width: `${percent}%`, backgroundColor: color ?? "var(--accent)" }}
          />
        )}
      </span>
      <span
        className={`flex h-20 w-full flex-col items-center justify-between rounded-md py-1 text-[10px] ${frame}`}
        style={{ backgroundColor: color ?? "#FFFFFF", color: readableTextColor(color) }}
      >
        <span className="h-3 opacity-80">{slot.auto ? t("printers.ams.auto") : ""}</span>
        <span className="max-w-full truncate px-0.5 text-xs font-bold">{occupied ? t("printers.ams.occupied") : (slot.reportedMaterial ?? t("printers.ams.emptySlot"))}</span>
        <span className="h-3 opacity-80">{percent === null ? "" : `${percent} %`}</span>
      </span>
    </>
  );

  const className = "flex min-w-0 flex-col items-center gap-1 px-1";
  const description = [code, spool, slot.inventoryName ?? "", loaded ? t("printers.ams.loaded") : ""].filter(Boolean).join(", ");
  return onSelect && !occupied ? (
    <button
      type="button"
      className={`${className} cursor-pointer`}
      onClick={() => onSelect(slot.slotIndex)}
      aria-label={description}
      title={description}
      aria-pressed={selected}
      data-loaded={loaded}
      data-pending={pending}
      data-mismatch={mismatch}
    >
      {content}
    </button>
  ) : (
    <div className={className} title={description} data-loaded={loaded} data-pending={pending} data-mismatch={mismatch}>
      {content}
    </div>
  );
}
