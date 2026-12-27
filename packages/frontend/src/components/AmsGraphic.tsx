import { useTranslation } from "react-i18next";
import { AMS_SLOTS_PER_UNIT, EXTERNAL_AMS_SLOT_INDEX, type AmsSlotView } from "@filapilot/shared";
import { AmsSlotTile } from "./AmsSlotTile.js";
import { AmsFilamentPaths } from "./AmsFilamentPaths.js";
import { AmsChangeNotice, type FilamentChange } from "./AmsChangeNotice.js";
import { amsSlotCode } from "../lib/amsDisplay.js";
import type { AmsMismatch } from "../lib/amsMismatch.js";

interface AmsGraphicProps {
  slots: AmsSlotView[];
  units: number[];
  activeSlotIndex: number | null;
  humidity: { unit: number; percent: number }[];
  change?: FilamentChange | null | undefined;
  selectedSlotIndex?: number | null;
  // Faecher, deren zugeordnete Spule nicht zum gemeldeten Material passt
  mismatches?: AmsMismatch[];
  // Nur mit Schreibrecht gesetzt: macht die Faecher anklickbar
  onSelect?: ((slotIndex: number) => void) | undefined;
}

const EMPTY = { reportedMaterial: null, reportedColorHex: null, remainingPercent: null, spoolId: null, spoolLabel: null };

function Humidity({ percent }: { percent: number }): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="mx-auto mb-1 flex w-fit items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] text-[var(--color-text-secondary)]">
      <svg viewBox="0 0 12 16" className="h-3 w-2" aria-hidden="true">
        <path d="M6 1 C6 1 1 7.5 1 10.5 a5 5 0 0 0 10 0 C11 7.5 6 1 6 1 Z" fill="var(--accent)" />
      </svg>
      <span>{t("printers.ams.humidity", { percent })}</span>
    </div>
  );
}

// Die AMS (und die externe Spule) grafisch, angelehnt an die Bambu-App. Die erste Reihe enthaelt auch die externe Spule.
export function AmsGraphic({ slots, units, activeSlotIndex, humidity, change, selectedSlotIndex, mismatches = [], onSelect }: AmsGraphicProps): React.JSX.Element {
  const bySlot = new Map(slots.map((slot) => [slot.slotIndex, slot]));
  // Zeigt ein Fach die Lager-Zeile (geteilter Drucker), bekommen auch die uebrigen eine leere - sonst staenden die Rollen versetzt.
  const shared = slots.some((slot) => slot.inventoryName !== undefined);
  const view = (slotIndex: number): AmsSlotView => bySlot.get(slotIndex) ?? { slotIndex, ...EMPTY, ...(shared ? { inventoryName: "" } : {}) };
  const tile = (slotIndex: number): React.JSX.Element => (
    <AmsSlotTile
      key={slotIndex}
      slot={view(slotIndex)}
      loaded={activeSlotIndex === slotIndex}
      pending={change?.slotIndex === slotIndex}
      selected={selectedSlotIndex === slotIndex}
      mismatch={mismatches.some((entry) => entry.slotIndex === slotIndex)}
      onSelect={onSelect}
    />
  );
  // Waehrend eines Wechsels zeigt der Weg des betroffenen Fachs nur bis zum Verteiler, sonst der des geladenen bis zur Duese.
  const pathSlot = change ? change.slotIndex : activeSlotIndex;
  const loaded = !change && activeSlotIndex !== null ? view(activeSlotIndex) : null;
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-2">
      {units.map((unit, row) => {
        const percent = humidity.find((entry) => entry.unit === unit)?.percent;
        return (
          <div key={unit} className="rounded-lg bg-[var(--color-bg)] py-2">
            {percent !== undefined && <Humidity percent={percent} />}
            <div className="grid grid-cols-5">
              {Array.from({ length: AMS_SLOTS_PER_UNIT }, (_, tray) => tile(unit * AMS_SLOTS_PER_UNIT + tray))}
              {row === 0 && <div className="grid border-l border-[var(--color-border)]">{tile(EXTERNAL_AMS_SLOT_INDEX)}</div>}
            </div>
            <AmsFilamentPaths
              unit={unit}
              withExternal={row === 0}
              slotIndex={pathSlot}
              color={pathSlot === null ? null : view(pathSlot).reportedColorHex}
              partial={Boolean(change)}
            />
          </div>
        );
      })}
      {change && <AmsChangeNotice change={change} />}
      {mismatches.length > 0 && (
        <div className="rounded-lg bg-[var(--color-warning-bg)] px-3 py-2 text-xs">
          {mismatches.map((entry) => (
            <p key={entry.slotIndex}>
              {t("printers.ams.mismatch", { slot: amsSlotCode(entry.slotIndex), reported: entry.reported, spool: entry.spoolLabel })}
            </p>
          ))}
          {onSelect && <p className="mt-1 text-[var(--color-text-secondary)]">{t("printers.ams.mismatchHint")}</p>}
        </div>
      )}
      {loaded && (
        <p className="text-sm font-medium text-[var(--color-ams-active-text)]">
          {t("printers.ams.loadedNow", {
            slot: [amsSlotCode(loaded.slotIndex), loaded.spoolLabel ?? loaded.reportedMaterial].filter(Boolean).join(" · ")
          })}
        </p>
      )}
    </div>
  );
}
