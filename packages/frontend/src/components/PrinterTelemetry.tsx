import { useTranslation } from "react-i18next";
import type { PrinterLiveStatus } from "@filapilot/shared";
import { LightSwitch } from "./LightSwitch.js";

type Telemetry = NonNullable<PrinterLiveStatus["telemetry"]>;

const SPEED_KEYS: Record<number, string> = {
  1: "printers.values.speedSilent",
  2: "printers.values.speedStandard",
  3: "printers.values.speedSport",
  4: "printers.values.speedLudicrous"
};

function temperatureText(current: number | null, target: number | null): string | null {
  if (current === null) {
    return null;
  }
  return target === null ? `${current} °C` : `${current} / ${target} °C`;
}

function Value({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <div className="min-w-0 rounded-lg bg-[var(--color-bg)] px-2 py-1.5">
      <div className="text-[10px] text-[var(--color-text-muted)]">{label}</div>
      <div className="text-xs font-semibold break-words">{value}</div>
    </div>
  );
}

function useValues(telemetry: Telemetry): { label: string; value: string }[] {
  const { t } = useTranslation();
  const fanNames = { part: t("printers.values.fan_part"), aux: t("printers.values.fan_aux"), chamber: t("printers.values.fan_chamber") };
  const fans = (["part", "aux", "chamber"] as const)
    .filter((fan) => telemetry.fans[fan] !== null)
    .map((fan) => `${fanNames[fan]} ${telemetry.fans[fan]} %`)
    .join(" · ");
  const speedKey = telemetry.speedLevel === null ? undefined : SPEED_KEYS[telemetry.speedLevel];
  const speed = [speedKey ? t(speedKey) : null, telemetry.speedPercent === null ? null : `${telemetry.speedPercent} %`]
    .filter(Boolean)
    .join(" · ");
  const entries = [
    { label: t("printers.values.nozzle"), value: temperatureText(telemetry.nozzleC, telemetry.nozzleTargetC) },
    { label: t("printers.values.bed"), value: temperatureText(telemetry.bedC, telemetry.bedTargetC) },
    { label: t("printers.values.fans"), value: fans || null },
    { label: t("printers.values.speed"), value: speed || null }
  ];
  return entries.flatMap(({ label, value }) => (value === null ? [] : [{ label, value }]));
}

interface PrinterTelemetryProps {
  printerId: string;
  status: PrinterLiveStatus | undefined;
  // Ab Bearbeiter: darf das Licht schalten
  canControl: boolean;
}

function Panel({ printerId, telemetry, canControl }: { printerId: string; telemetry: Telemetry; canControl: boolean }): React.JSX.Element | null {
  const values = useValues(telemetry);
  if (values.length === 0 && telemetry.lightOn === null) {
    return null;
  }
  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <div className="grid grid-cols-2 gap-1.5">
        {values.map((entry) => (
          <Value key={entry.label} label={entry.label} value={entry.value} />
        ))}
      </div>
      {telemetry.lightOn !== null && <LightSwitch printerId={printerId} on={telemetry.lightOn} canControl={canControl} />}
    </div>
  );
}

// Temperaturen, Luefter und Geschwindigkeit zum Ablesen, dazu das Kammerlicht - nur bei bestehender Verbindung.
export function PrinterTelemetry({ printerId, status, canControl }: PrinterTelemetryProps): React.JSX.Element | null {
  if (!status?.connected || !status.telemetry) {
    return null;
  }
  return <Panel printerId={printerId} telemetry={status.telemetry} canControl={canControl} />;
}
