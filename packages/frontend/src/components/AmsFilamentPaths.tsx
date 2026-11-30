import { AMS_SLOTS_PER_UNIT, EXTERNAL_AMS_SLOT_INDEX } from "@filapilot/shared";

// Koordinaten in einer 500 Einheiten breiten Flaeche: fuenf gleich breite Spalten (vier Faecher + extern). Wie in Bambu
// Studio laufen die AMS-Faecher in einem Verteiler zusammen; die Duese steht zwischen AMS und externer Spule.
const COLUMN_WIDTH = 100;
const HUB_X = 200;
const NOZZLE_X = 400;
const EXTERNAL_X = AMS_SLOTS_PER_UNIT * COLUMN_WIDTH + COLUMN_WIDTH / 2;

// Weg einer Spalte (0-3, extern = 4): ganz bis zur Duese (geladen) oder nur bis zum Verteiler (waehrend eines Wechsels).
function pathFrom(column: number, full: boolean): string {
  if (column === AMS_SLOTS_PER_UNIT) {
    return full ? `M ${EXTERNAL_X} 0 V 24 H ${NOZZLE_X} V 36` : `M ${EXTERNAL_X} 0 V 24`;
  }
  const toHub = `M ${column * COLUMN_WIDTH + COLUMN_WIDTH / 2} 0 V 12 H ${HUB_X}`;
  return full ? `${toHub} V 24 H ${NOZZLE_X} V 36` : toHub;
}

function columnOf(slotIndex: number | null, unit: number, withExternal: boolean): number | null {
  if (slotIndex === null) {
    return null;
  }
  if (slotIndex === EXTERNAL_AMS_SLOT_INDEX) {
    return withExternal ? AMS_SLOTS_PER_UNIT : null;
  }
  return Math.floor(slotIndex / AMS_SLOTS_PER_UNIT) === unit ? slotIndex % AMS_SLOTS_PER_UNIT : null;
}

interface AmsFilamentPathsProps {
  // Einheit dieser Reihe und ob sie die externe Spule enthaelt
  unit: number;
  withExternal: boolean;
  slotIndex: number | null;
  color: string | null;
  // true: Filament ist unterwegs (wird geladen, entladen oder gewechselt)
  partial: boolean;
}

// Filamentwege von den Faechern zur Duese; der Weg des geladenen (bzw. wechselnden) Fachs ist dick in dessen Farbe.
export function AmsFilamentPaths({ unit, withExternal, slotIndex, color, partial }: AmsFilamentPathsProps): React.JSX.Element {
  const columns = Array.from({ length: AMS_SLOTS_PER_UNIT + (withExternal ? 1 : 0) }, (_, column) => column);
  const column = columnOf(slotIndex, unit, withExternal);
  const filament = color ?? "var(--accent)";
  const activePath = column === null ? null : pathFrom(column, !partial);
  const nozzle = column !== null && !partial ? filament : "empty";

  return (
    <div aria-hidden="true">
      <svg viewBox="0 0 500 36" preserveAspectRatio="none" className="block h-9 w-full" fill="none">
        {columns.map((index) => (
          <path key={index} d={pathFrom(index, true)} stroke="var(--color-border-strong)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        ))}
        {activePath && (
          <>
            {/* gruener Rand, damit der Weg bei jeder Filamentfarbe auffaellt - auch bei Weiss */}
            <path d={activePath} data-path-edge={slotIndex} stroke="var(--color-ams-active)" strokeWidth="10" vectorEffect="non-scaling-stroke" />
            <path
              d={activePath}
              {...(partial ? { "data-partial-path": slotIndex } : { "data-active-path": slotIndex })}
              stroke={filament}
              strokeWidth="5"
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}
        <rect x="178" y="8" width="44" height="8" rx="2" fill="var(--color-border-strong)" />
      </svg>
      <svg viewBox="0 0 20 24" className="relative left-[80%] block h-6 w-5 -translate-x-1/2" data-nozzle={nozzle}>
        <rect x="2" y="1" width="16" height="15" rx="3" fill="var(--color-text-muted)" />
        <path d="M6 16 H14 L10 23 Z" fill="var(--color-text-muted)" />
        <circle
          cx="10"
          cy="8.5"
          r="4.5"
          fill={nozzle === "empty" ? "#FFFFFF" : nozzle}
          stroke={nozzle === "empty" ? "#555555" : "var(--color-ams-active)"}
          strokeWidth={nozzle === "empty" ? 0.75 : 2}
        />
      </svg>
    </div>
  );
}
