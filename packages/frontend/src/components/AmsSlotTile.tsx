import { useTranslation } from "react-i18next";
import type { AmsSlotView } from "@filapilot/shared";
import { amsSlotCode, readableTextColor } from "../lib/amsDisplay.js";

interface AmsSlotTileProps {
  slot: AmsSlotView;
  // Aus diesem Fach ist gerade Filament geladen
  loaded: boolean;
  onSelect?: ((slotIndex: number) => void) | undefined;
}

// Ein Fach wie in der Bambu-App: Kuerzel, zugeordnete Spule, Fuellstand und eine Rolle in der gemeldeten Farbe.
export function AmsSlotTile({ slot, loaded, onSelect }: AmsSlotTileProps): React.JSX.Element {
  const { t } = useTranslation();
  const code = amsSlotCode(slot.slotIndex);
  const color = slot.reportedColorHex;
  const spool = slot.spoolLabel ?? t("printers.ams.none");
  const percent = slot.remainingPercent === null ? null : Math.round(slot.remainingPercent);

  const content = (
    <>
      <span className="rounded-full border border-[var(--color-border)] bg-white px-1.5 text-[10px] font-semibold text-[var(--color-text-secondary)]">
        {code}
      </span>
      <span
        className={`line-clamp-3 flex h-10 w-full items-center justify-center text-center text-[10px] leading-tight break-words hyphens-auto ${
          slot.spoolLabel ? "text-[var(--color-text-primary)]" : "text-[var(--color-text-muted)]"
        }`}
      >
        {spool}
      </span>
      <span className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-border)]">
        {percent !== null && (
          <span
            className="block h-full rounded-full border border-black/20"
            style={{ width: `${percent}%`, backgroundColor: color ?? "var(--accent)" }}
          />
        )}
      </span>
      <span
        className={`flex h-20 w-full flex-col items-center justify-between rounded-md border py-1 text-[10px] ${
          slot.reportedMaterial ? "border-black/20" : "border-dashed border-[var(--color-text-muted)]"
        } ${loaded ? "outline-2 outline-offset-1 outline-[var(--accent)]" : ""}`}
        style={{ backgroundColor: color ?? "#FFFFFF", color: readableTextColor(color) }}
      >
        <span className="h-3 opacity-80">{slot.auto ? t("printers.ams.auto") : ""}</span>
        <span className="max-w-full truncate px-0.5 text-xs font-bold">{slot.reportedMaterial ?? t("printers.ams.emptySlot")}</span>
        <span className="h-3 opacity-80">{percent === null ? "" : `${percent} %`}</span>
      </span>
    </>
  );

  const className = "flex min-w-0 flex-col items-center gap-1 px-1";
  const description = [code, spool, loaded ? t("printers.ams.loaded") : ""].filter(Boolean).join(", ");
  return onSelect ? (
    <button
      type="button"
      className={`${className} cursor-pointer`}
      onClick={() => onSelect(slot.slotIndex)}
      aria-label={description}
      title={description}
      data-loaded={loaded}
    >
      {content}
    </button>
  ) : (
    <div className={className} title={description} data-loaded={loaded}>
      {content}
    </div>
  );
}
