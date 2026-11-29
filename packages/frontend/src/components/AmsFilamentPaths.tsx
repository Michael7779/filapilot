import { AMS_SLOTS_PER_UNIT, EXTERNAL_AMS_SLOT_INDEX } from "@filapilot/shared";

// Koordinaten in einer 500 Einheiten breiten Flaeche: fuenf gleich breite Spalten (vier Faecher + extern), Duese unter x = 300.
const COLUMN_WIDTH = 100;
const NOZZLE_X = 300;
const AMS_HUB_X = 200;
const EXTERNAL_X = AMS_SLOTS_PER_UNIT * COLUMN_WIDTH + COLUMN_WIDTH / 2;

function pathFrom(column: number): string {
  const x = column * COLUMN_WIDTH + COLUMN_WIDTH / 2;
  return `M ${x} 0 V 12 H ${AMS_HUB_X} V 24 H ${NOZZLE_X} V 36`;
}

const EXTERNAL_PATH = `M ${EXTERNAL_X} 0 V 24 H ${NOZZLE_X} V 36`;

interface AmsFilamentPathsProps {
  activeSlotIndex: number | null;
  activeColor: string | null;
}

// Filamentwege von den Faechern zur Duese; der Weg des geladenen Fachs ist in dessen Farbe gezeichnet.
export function AmsFilamentPaths({ activeSlotIndex, activeColor }: AmsFilamentPathsProps): React.JSX.Element {
  const columns = Array.from({ length: AMS_SLOTS_PER_UNIT }, (_, column) => column);
  let activePath: string | null = null;
  if (activeSlotIndex === EXTERNAL_AMS_SLOT_INDEX) {
    activePath = EXTERNAL_PATH;
  } else if (activeSlotIndex !== null && activeSlotIndex < AMS_SLOTS_PER_UNIT) {
    activePath = pathFrom(activeSlotIndex);
  }
  const color = activePath ? (activeColor ?? "var(--accent)") : null;

  return (
    <div aria-hidden="true">
      <svg viewBox="0 0 500 36" preserveAspectRatio="none" className="block h-9 w-full" fill="none">
        {[...columns.map(pathFrom), EXTERNAL_PATH].map((d) => (
          <path key={d} d={d} stroke="var(--color-text-muted)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity="0.5" />
        ))}
        {activePath && color && (
          <>
            {/* dunkler Rand, damit auch ein weisser Filamentweg sichtbar bleibt */}
            <path d={activePath} stroke="#555555" strokeWidth="5" vectorEffect="non-scaling-stroke" />
            <path d={activePath} data-active-path={activeSlotIndex} stroke={color} strokeWidth="3" vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      <svg viewBox="0 0 20 24" className="relative left-[60%] block h-6 w-5 -translate-x-1/2">
        <rect x="2" y="1" width="16" height="15" rx="3" fill="var(--color-text-muted)" />
        <path d="M6 16 H14 L10 23 Z" fill="var(--color-text-muted)" />
        <circle cx="10" cy="8.5" r="4.5" fill={color ?? "#FFFFFF"} stroke="#555555" strokeWidth="0.75" />
      </svg>
    </div>
  );
}
