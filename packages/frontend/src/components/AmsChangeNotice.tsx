import { useTranslation } from "react-i18next";
import type { PrinterLiveStatus } from "@filapilot/shared";
import { amsSlotCode } from "../lib/amsDisplay.js";

export type FilamentChange = NonNullable<PrinterLiveStatus["filamentChange"]>;

const LABEL_KEYS = {
  loading: "printers.ams.changeLoading",
  unloading: "printers.ams.changeUnloading",
  changing: "printers.ams.changeChanging"
} as const;

// "Filament wird geladen …" unter der AMS-Grafik, wie in der Bambu-App.
export function AmsChangeNotice({ change }: { change: FilamentChange }): React.JSX.Element {
  const { t } = useTranslation();
  const slot = change.slotIndex === null ? "" : ` (${amsSlotCode(change.slotIndex)})`;
  return (
    <p role="status" className="text-sm font-medium text-[var(--color-ams-active-text)]">
      {`${t(LABEL_KEYS[change.action])}${slot}`}
    </p>
  );
}
