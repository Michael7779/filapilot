import type { PrinterLiveStatus } from "@filapilot/shared";

// Messwerte aus dem Report. Was fehlt oder nicht plausibel ist, wird null. Die Kammertemperatur bleibt aussen vor:
// der P1S hat dafuer offenbar keinen Fuehler.
type Telemetry = NonNullable<PrinterLiveStatus["telemetry"]>;

const MAX_TEMPERATURE_C = 500;
const FAN_STEPS = 15;
// So viele Stufen entsprechen 10 Prozent.
const STEPS_PER_TEN_PERCENT = 1.5;
const BYTE_PER_TEN_PERCENT = 25.5;
const MAX_FAN_GEAR = 0xffffffff;
const MAX_SPEED_PERCENT = 500;

function toNumber(value: unknown): number | null {
  let number = Number.NaN;
  if (typeof value === "number") {
    number = value;
  } else if (typeof value === "string" && value.trim() !== "") {
    number = Number(value);
  }
  return Number.isFinite(number) ? number : null;
}

function within(value: unknown, min: number, max: number): number | null {
  const number = toNumber(value);
  return number !== null && number >= min && number <= max ? number : null;
}

function temperature(value: unknown): number | null {
  const degrees = within(value, 0, MAX_TEMPERATURE_C);
  return degrees === null ? null : Math.round(degrees);
}

// Grobe Meldung in Stufen 0-15: Prozent in Zehnerschritten, abgerundet wie in Bambu Studio (DevFan.cpp).
function percentFromStep(value: unknown): number | null {
  const step = within(value, 0, FAN_STEPS);
  return step === null ? null : Math.floor(step / STEPS_PER_TEN_PERCENT) * 10;
}

// Genaue Meldung 0-255: auf Zehnerschritte gerundet wie im Luefter-Dialog von Bambu Studio (FanControl.cpp).
function percentFromByte(byte: number): number {
  return Math.round(byte / BYTE_PER_TEN_PERCENT) * 10;
}

// "fan_gear" packt alle drei Luefter in eine 32-Bit-Zahl, je ein Byte: Bauteil (Bits 0-7), Aux (8-15), Gehaeuse (16-23). Meldet
// der Drucker das Feld, nimmt Bambu Studio nur dieses; die groben Stufen daneben sind ungenauer (60 % koennen dort als 50 %
// ankommen). Ohne brauchbares "fan_gear" gelten die Stufen.
function fanSpeeds(print: Record<string, unknown>): Telemetry["fans"] {
  const gear = within(print.fan_gear, 0, MAX_FAN_GEAR);
  if (gear !== null && Number.isInteger(gear)) {
    return {
      part: percentFromByte(gear & 0xff),
      aux: percentFromByte((gear >>> 8) & 0xff),
      chamber: percentFromByte((gear >>> 16) & 0xff)
    };
  }
  return {
    part: percentFromStep(print.cooling_fan_speed),
    aux: percentFromStep(print.big_fan1_speed),
    chamber: percentFromStep(print.big_fan2_speed)
  };
}

function speedLevel(value: unknown): number | null {
  const level = within(value, 1, 4);
  return level !== null && Number.isInteger(level) ? level : null;
}

function chamberLight(report: unknown): boolean | null {
  if (!Array.isArray(report)) {
    return null;
  }
  const light = report.find(
    (entry: unknown): entry is { mode?: unknown } =>
      typeof entry === "object" && entry !== null && "node" in entry && entry.node === "chamber_light"
  );
  if (light?.mode === "on" || light?.mode === "flashing") {
    return true;
  }
  return light?.mode === "off" ? false : null;
}

export function parseLayers(print: Record<string, unknown>): PrinterLiveStatus["layers"] {
  const current = toNumber(print.layer_num);
  const total = toNumber(print.total_layer_num);
  if (current === null || total === null || !Number.isInteger(current) || !Number.isInteger(total)) {
    return null;
  }
  return total >= 1 && current >= 0 && current <= total ? { current, total } : null;
}

export function parseTelemetry(print: Record<string, unknown>): Telemetry {
  return {
    nozzleC: temperature(print.nozzle_temper),
    nozzleTargetC: temperature(print.nozzle_target_temper),
    bedC: temperature(print.bed_temper),
    bedTargetC: temperature(print.bed_target_temper),
    fans: fanSpeeds(print),
    speedLevel: speedLevel(print.spd_lvl),
    speedPercent: within(print.spd_mag, 1, MAX_SPEED_PERCENT),
    lightOn: chamberLight(print.lights_report)
  };
}
