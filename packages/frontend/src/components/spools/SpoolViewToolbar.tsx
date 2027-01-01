import { useTranslation } from "react-i18next";
import type { useSpoolDensity } from "../../hooks/useSpoolDensity.js";
import type { useSpoolPreferences } from "../../hooks/useSpoolPreferences.js";
import { SpoolDensitySwitch, SpoolViewSwitch } from "../SpoolViewControls.js";

type Preferences = ReturnType<typeof useSpoolPreferences>;
type Density = ReturnType<typeof useSpoolDensity>;

interface SpoolViewToolbarProps {
  showArchived: boolean;
  setShowArchived: (value: boolean) => void;
  selectedId: string | null;
  exporting: boolean;
  handleExport: (format: "csv" | "json" | "xlsx") => Promise<void>;
  view: Preferences["view"];
  setView: Preferences["setView"];
  density: Density["density"];
  setDensity: Density["setDensity"];
  // Fehlt, wenn in diesem Lager nicht importiert werden darf
  onSpoolmanImport?: (() => void) | undefined;
}

export function SpoolViewToolbar({
  showArchived,
  setShowArchived,
  selectedId,
  exporting,
  handleExport,
  view,
  setView,
  density,
  setDensity,
  onSpoolmanImport
}: SpoolViewToolbarProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label className="flex w-fit items-center gap-2 text-sm text-[var(--color-text-secondary)]">
        <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
        {t("spools.showArchived")}
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {selectedId && (
          <span className="text-xs text-[var(--color-text-muted)]">
            {t("spools.export.label")}{" "}
            {(["xlsx", "csv", "json"] as const).map((format, index) => (
              <span key={format}>
                {index > 0 && " · "}
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleExport(format)}
                  className="font-medium disabled:opacity-60"
                  style={{ color: "var(--accent)" }}
                >
                  {t(`spools.export.${format}`)}
                </button>
              </span>
            ))}
          </span>
        )}
        {onSpoolmanImport && (
          <button type="button" onClick={onSpoolmanImport} className="text-xs font-medium" style={{ color: "var(--accent)" }}>
            {t("spoolman.open")}
          </button>
        )}
        {view === "list" && <SpoolDensitySwitch density={density} onChange={setDensity} />}
        <SpoolViewSwitch view={view} onChange={setView} />
      </div>
    </div>
  );
}
