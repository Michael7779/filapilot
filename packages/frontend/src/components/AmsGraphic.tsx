import { useTranslation } from "react-i18next";
import { AMS_SLOTS_PER_UNIT, EXTERNAL_AMS_SLOT_INDEX, type AmsSlotView } from "@filapilot/shared";
import { AmsSlotTile } from "./AmsSlotTile.js";
import { AmsFilamentPaths } from "./AmsFilamentPaths.js";

interface AmsGraphicProps {
  slots: AmsSlotView[];
  units: number[];
  activeSlotIndex: number | null;
  humidity: { unit: number; percent: number }[];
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
export function AmsGraphic({ slots, units, activeSlotIndex, humidity, onSelect }: AmsGraphicProps): React.JSX.Element {
  const bySlot = new Map(slots.map((slot) => [slot.slotIndex, slot]));
  const view = (slotIndex: number): AmsSlotView => bySlot.get(slotIndex) ?? { slotIndex, ...EMPTY };
  const tile = (slotIndex: number): React.JSX.Element => (
    <AmsSlotTile key={slotIndex} slot={view(slotIndex)} loaded={activeSlotIndex === slotIndex} onSelect={onSelect} />
  );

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
            {/* Bei mehreren Einheiten waeren die Wege irrefuehrend - dort zeigt nur der Rahmen das geladene Fach. */}
            {units.length === 1 && (
              <AmsFilamentPaths
                activeSlotIndex={activeSlotIndex}
                activeColor={activeSlotIndex === null ? null : view(activeSlotIndex).reportedColorHex}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
