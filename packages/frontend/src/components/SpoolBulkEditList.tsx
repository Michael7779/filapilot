import { useTranslation } from "react-i18next";
import type { SpoolWithRelations } from "@filapilot/shared";
import { formatEuro } from "../lib/formatEuro.js";
import { ColorDot } from "./SpoolViews.js";

interface SpoolBulkEditListProps {
  spools: SpoolWithRelations[];
  selected: ReadonlySet<string>;
  showTare: boolean;
  onToggle: (spoolId: string) => void;
}

// Auswahlliste der Massenaenderung: je Spule die Angaben, damit man sieht, wo etwas fehlt.
export function SpoolBulkEditList({ spools, selected, showTare, onToggle }: SpoolBulkEditListProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const tareText = (spool: SpoolWithRelations): string => (spool.tareWeightG === null ? t("massEdit.noTare") : t("massEdit.tareValue", { value: spool.tareWeightG }));
  const details = (spool: SpoolWithRelations): string =>
    [
      spool.purchasePriceCents === null ? t("massEdit.noPrice") : formatEuro(spool.purchasePriceCents, i18n.language),
      spool.location || t("massEdit.noLocation"),
      ...(showTare ? [tareText(spool)] : []),
      `${spool.remainingWeightG} g`
    ].join(" · ");

  return (
    <ul className="max-h-72 shrink-0 overflow-y-auto rounded-lg border border-[var(--color-border)]">
      {spools.map((spool) => (
        <li key={spool.id} className="border-b border-[var(--color-border)] last:border-b-0">
          <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
            <input type="checkbox" checked={selected.has(spool.id)} onChange={() => onToggle(spool.id)} />
            <ColorDot hex={spool.colorHex} size="h-4 w-4" />
            <span className="min-w-0 flex-1">
              {spool.manufacturerName} {spool.materialName} · {spool.colorName}
              <span className="block text-xs text-[var(--color-text-muted)]">{details(spool)}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}
