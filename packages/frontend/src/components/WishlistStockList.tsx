import { useTranslation } from "react-i18next";
import type { WishlistStockPreview } from "@filapilot/shared";
import { formatEuro } from "../lib/formatEuro.js";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import type { StockChoices } from "../lib/wishlistStock.js";
import { ColorDot } from "./SpoolViews.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";

interface WishlistStockListProps {
  preview: WishlistStockPreview;
  choices: StockChoices;
  onChoose: (itemId: string, inventoryId: string) => void;
}

// Liste der Wuensche, aus denen ungeoeffnete Spulen entstehen, je Wunsch mit Lager-Auswahl. Wuensche, aus denen nichts
// angelegt werden kann, stehen mit dem Grund da und werden uebersprungen.
export function WishlistStockList({ preview, choices, onChoose }: WishlistStockListProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const inventories = sortAlphabetically(preview.inventories, (inventory) => inventory.name, i18n.language);
  return (
    <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
      {preview.entries.map((entry) => (
        <li key={entry.itemId} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--color-border)] p-3">
          <div className="min-w-48 flex-1">
            <div className="flex flex-wrap items-center gap-2 font-medium">
              {entry.colorHex && <ColorDot hex={entry.colorHex} size="h-3 w-3" />}
              <span className="tabular-nums">{entry.quantity}x</span>
              {[entry.manufacturerName, entry.materialName, entry.colorName].filter(Boolean).join(" · ") || entry.title}
            </div>
            <div className="text-xs text-[var(--color-text-muted)]">
              {[
                entry.delivery === "ANY" ? null : t(`wishlist.delivery.${entry.delivery}`),
                entry.unitPriceCents === null ? t("wishlist.stock.noPrice") : t("wishlist.stock.price", { price: formatEuro(entry.unitPriceCents, i18n.language) }),
                entry.addedByName
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
            {entry.fromGuest && <div className="text-xs text-[var(--color-warning)]">{t("wishlist.stock.fromGuest")}</div>}
            {entry.blockReason && <div className="text-xs text-[var(--color-danger)]">{t(`wishlist.stock.block.${entry.blockReason}`)}</div>}
          </div>
          {entry.blockReason === null && (
            <select
              value={choices[entry.itemId] ?? ""}
              aria-label={t("wishlist.stock.inventory")}
              onChange={(event) => onChoose(entry.itemId, event.target.value)}
              className={WISHLIST_INPUT_CLASS}
            >
              {inventories.map((inventory) => (
                <option key={inventory.id} value={inventory.id}>
                  {inventory.name}
                </option>
              ))}
            </select>
          )}
        </li>
      ))}
    </ul>
  );
}
