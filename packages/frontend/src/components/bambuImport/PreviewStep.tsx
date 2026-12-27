import { useTranslation } from "react-i18next";
import type { BambuPreview } from "@filapilot/shared";
import { hasUndecidedLink } from "../../lib/importLinks.js";
import { SpoolLinkSelect } from "./SpoolLinkSelect.js";

interface PreviewStepProps {
  preview: BambuPreview;
  selected: Set<string>;
  setSelected: (value: Set<string>) => void;
  toggle: (cloudId: string) => void;
  links: Record<string, string>;
  setLink: (cloudId: string, value: string) => void;
  updateExisting: boolean;
  setUpdateExisting: (value: boolean) => void;
  actionIds: string[];
  busy: boolean;
  handleImport: () => Promise<void>;
  close: () => void;
}

export function PreviewStep(props: PreviewStepProps): React.JSX.Element {
  const { preview, selected, setSelected, toggle, links, setLink } = props;
  const { updateExisting, setUpdateExisting, actionIds, busy, handleImport, close } = props;
  const { t } = useTranslation();
  const undecided = hasUndecidedLink(links, actionIds);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-[var(--color-text-secondary)]">
        {t("bambu.found", { count: preview.rows.length })}
        {preview.skipped > 0 && ` ${t("bambu.skippedEntries", { count: preview.skipped })}`}
      </p>
      <div className="flex gap-3 text-xs font-medium" style={{ color: "var(--accent)" }}>
        <button type="button" onClick={() => setSelected(new Set(preview.rows.filter((row) => !row.alreadyImported).map((row) => row.cloudId)))}>
          {t("bambu.selectNew")}
        </button>
        <button type="button" onClick={() => setSelected(new Set())}>
          {t("bambu.selectNone")}
        </button>
      </div>
      <ul className="max-h-72 overflow-y-auto rounded-lg border border-[var(--color-border)]">
        {preview.rows.map((row) => (
          <li key={row.cloudId} className="border-t border-[var(--color-border)] first:border-t-0">
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
              <input type="checkbox" checked={selected.has(row.cloudId)} onChange={() => toggle(row.cloudId)} />
              <span
                className="h-4 w-4 shrink-0 rounded-full border border-[var(--color-border)]"
                style={{ backgroundColor: row.colorHex ?? "#cccccc" }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {row.vendor} {row.materialName} · {row.colorName}
                </span>
                <span className="block truncate text-xs text-[var(--color-text-muted)]">
                  {row.remainingG} g / {row.totalG} g
                  {row.deviceName && row.inPrinter ? ` · ${row.deviceName}` : ""}
                  {!row.manufacturerExists ? ` · ${t("bambu.newManufacturer")}` : ""}
                  {row.status !== null && row.status !== 0 ? ` · ${t("bambu.otherStatus", { status: row.status })}` : ""}
                </span>
              </span>
              {row.alreadyImported && (
                <span className="shrink-0 rounded-full bg-[var(--color-bg)] px-2 py-0.5 text-xs text-[var(--color-text-muted)]">{t("bambu.alreadyImported")}</span>
              )}
            </label>
            {selected.has(row.cloudId) && row.candidates.length + row.others.length > 0 && (
              <SpoolLinkSelect row={row} links={links} onChange={(value) => setLink(row.cloudId, value)} />
            )}
          </li>
        ))}
      </ul>
      <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
        <input type="checkbox" checked={updateExisting} onChange={(event) => setUpdateExisting(event.target.checked)} />
        {t("bambu.updateExisting")}
      </label>
      <p className="text-xs text-[var(--color-text-muted)]">{t("bambu.mappingHint")}</p>
      {undecided && <p className="text-sm text-[var(--color-text-secondary)]">{t("bambu.undecidedRows")}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
          {t("common.cancel")}
        </button>
        <button
          type="button"
          disabled={busy || actionIds.length === 0 || undecided}
          onClick={() => void handleImport()}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {t("bambu.importCount", { count: actionIds.length })}
        </button>
      </div>
    </div>
  );
}
