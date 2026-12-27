import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import type { InventorySheetData, SheetRow } from "../../lib/inventorySheet.js";
import { ColorDot } from "../SpoolViews.js";

interface InventorySheetProps {
  sheet: InventorySheetData;
  // Name des Lagers bzw. "Alle Lager"
  title: string;
  // Spulen im Bestand ohne Filter (ohne archivierte)
  totalCount: number;
  today: Date;
}

const BLANK_ROWS = 6;
const HEAD = "py-1 pr-2 text-left align-bottom font-medium";
const CELL = "py-1.5 pr-2 align-top";

function Row({ row }: { row: SheetRow }): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const packaging = t(row.isRefill ? "spools.packaging.refill" : "spools.packaging.withSpoolShort");
  const state = row.opened
    ? `${row.remainingWeightG.toLocaleString(i18n.language)} g`
    : [row.count > 1 ? t("spools.sheet.pieces", { count: row.count }) : null, t("spools.unopened"), packaging].filter(Boolean).join(" · ");
  return (
    <tr className="break-inside-avoid border-b border-[var(--color-border)]">
      <td className={CELL}>
        <span data-check className="mt-0.5 block h-3.5 w-3.5 border border-black" />
      </td>
      <td className={CELL}>
        <span className="flex items-center gap-1.5" style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
          <ColorDot hex={row.colorHex} hex2={row.colorHex2} size="h-3 w-3 shrink-0" />
          {row.colorName}
        </span>
      </td>
      <td className={CELL}>
        {row.manufacturerName} · {row.materialName}
      </td>
      <td className={CELL}>{state}</td>
      <td className={`${CELL} break-words`}>
        {row.count > 1 && <span className="block">{t("spools.sheet.counted")} ______</span>}
        {row.note}
      </td>
    </tr>
  );
}

// Das Blatt selbst: je Zeile ein Kaestchen zum Abhaken, unten Platz fuer Spulen, die in der Liste fehlen.
export function InventorySheet({ sheet, title, totalCount, today }: InventorySheetProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const date = today.toLocaleDateString(i18n.language, { day: "2-digit", month: "2-digit", year: "numeric" });
  const count = sheet.spoolCount === totalCount ? t("spools.sheet.count", { count: totalCount }) : t("spools.sheet.countSome", { shown: sheet.spoolCount, total: totalCount });
  return (
    <div className="text-xs text-black">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{t("spools.sheet.heading", { name: title })}</h2>
        <span>
          {t("spools.sheet.date", { date })} · {count}
        </span>
      </div>
      <p className="mt-1 mb-3">{t("spools.sheet.signature")}</p>
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          <col className="w-7" />
          <col className="w-[21%]" />
          <col className="w-[25%]" />
          <col className="w-[29%]" />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b border-black">
            {(["there", "color", "filament", "inApp", "remark"] as const).map((column) => (
              <th key={column} className={HEAD}>
                {t(`spools.sheet.columns.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sheet.groups.map((group) => (
            <Fragment key={group.key}>
              <tr className="break-after-avoid">
                <th colSpan={5} className="pt-3 pb-1 text-left text-[13px] font-semibold">
                  {[group.inventoryName, group.location ?? group.materialName].filter(Boolean).join(" · ")}
                </th>
              </tr>
              {group.rows.map((row) => (
                <Row key={row.key} row={row} />
              ))}
            </Fragment>
          ))}
          <tr className="break-after-avoid">
            <th colSpan={5} className="pt-4 pb-1 text-left text-[13px] font-semibold">
              {t("spools.sheet.found")}
            </th>
          </tr>
          {Array.from({ length: BLANK_ROWS }, (_, index) => (
            <tr key={index} data-blank className="h-7 break-inside-avoid border-b border-[var(--color-border)]">
              <td colSpan={5} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
