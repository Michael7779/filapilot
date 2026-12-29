import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import type { WishlistChosenDelivery, WishlistItem, WishlistOrderLine, WishlistStatus } from "@filapilot/shared";
import { STATUS_ORDER, STATUS_STYLE } from "../lib/wishlistStatus.js";
import { ColorDot } from "./SpoolViews.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";
import { WishlistPriceField } from "./WishlistPriceField.js";
import { WishlistDeliveryBadge } from "./WishlistDeliveryBadge.js";
import { WishlistAccessoryTag } from "./WishlistAccessoryTag.js";
import type { BulkPatch } from "./WishlistOrderView.js";

interface WishlistOrderLineRowProps {
  line: WishlistOrderLine<WishlistItem>;
  canEdit: (item: WishlistItem) => boolean;
  // Welche Wuensche der Position man aendern darf (Auswahl, Status, Preis, Lieferform)
  canManage?: (item: WishlistItem) => boolean;
  // Richtpreis des Materials passend zur Lieferform der Position (Spule oder Nachfuellung)
  suggestionCents: number | null;
  onBulk: (ids: string[], patch: BulkPatch) => void;
  onEdit: (item: WishlistItem) => void;
  onRemove: (item: WishlistItem) => void;
}

const CHOSEN_DELIVERIES: readonly WishlistChosenDelivery[] = ["SPOOL", "REFILL"];

function toDelivery(value: string): WishlistChosenDelivery | null {
  return CHOSEN_DELIVERIES.find((delivery) => delivery === value) ?? null;
}

function toStatus(value: string): WishlistStatus | null {
  return STATUS_ORDER.find((status) => status === value) ?? null;
}

// Eine Position der Bestellliste: gleiche Wuensche mehrerer Personen (gleicher Hersteller, gleiches Material, gleiche
// Farbe) sind zusammengefasst. Auswahl, Status und Preis gelten fuer alle zugehoerigen Wuensche auf einmal.
export function WishlistOrderLineRow({ line, canEdit, canManage = () => true, suggestionCents, onBulk, onEdit, onRemove }: WishlistOrderLineRowProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const checkbox = useRef<HTMLInputElement>(null);
  const ids = line.items.filter(canManage).map((item) => item.id);
  const locked = ids.length === 0;
  const isAccessory = line.kind === "ACCESSORY";

  useEffect(() => {
    if (checkbox.current) {
      checkbox.current.indeterminate = line.selection === "some";
    }
  }, [line.selection]);

  return (
    <li className="flex flex-wrap items-start gap-3 rounded-xl border border-[var(--color-border)] bg-white p-3">
      <input
        ref={checkbox}
        type="checkbox"
        disabled={locked}
        checked={line.selection === "all"}
        aria-label={t("wishlist.order.select", { title: line.title })}
        onChange={(event) => onBulk(ids, { inOrder: event.target.checked })}
        className="mt-1 h-4 w-4 shrink-0"
      />
      <div className="min-w-48 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">
            <span className="mr-1 tabular-nums">{line.totalQuantity}x</span>
            {line.title}
          </span>
          {isAccessory ? <WishlistAccessoryTag shopUrl={line.shopUrl} /> : <WishlistDeliveryBadge delivery={line.delivery} warnIfAny={line.selection !== "none"} />}
          {line.items.every((item) => item.stockedAt) && (
            <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ backgroundColor: "var(--color-accent-bg)", color: "var(--accent)" }}>
              {t("wishlist.stock.stocked")}
            </span>
          )}
          {line.status !== "MIXED" && (
            <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ backgroundColor: STATUS_STYLE[line.status].bg, color: STATUS_STYLE[line.status].fg }}>
              {t(`wishlist.status.${line.status}`)}
            </span>
          )}
        </div>
        {(line.manufacturerName || line.materialName || line.colorName) && (
          <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
            {line.colorHex && <ColorDot hex={line.colorHex} size="h-3 w-3" />}
            {[line.manufacturerName, line.materialName, line.colorName].filter(Boolean).join(" · ")}
          </div>
        )}
        <ul className="mt-1 flex flex-col gap-0.5 text-xs text-[var(--color-text-secondary)]">
          {line.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-2">
              <span>
                {item.addedByName} · <span className="tabular-nums">{item.quantity}x</span>
                {item.note ? ` · ${item.note}` : ""}
              </span>
              {canEdit(item) && (
                <span className="flex gap-2 font-medium">
                  <button type="button" onClick={() => onEdit(item)} style={{ color: "var(--accent)" }}>
                    {t("common.edit")}
                  </button>
                  <button type="button" onClick={() => onRemove(item)} className="text-[var(--color-danger)]">
                    {t("common.delete")}
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {ids.length === line.items.length && line.selection !== "none" && (
          <WishlistPriceField
            label={t(isAccessory ? "wishlist.price.labelPiece" : "wishlist.price.label")}
            quantity={line.selectedQuantity}
            unitPriceCents={line.unitPriceCents}
            mixed={line.priceMixed}
            suggestionCents={suggestionCents}
            onChange={(cents) => onBulk(ids, { unitPriceCents: cents })}
          />
        )}
      </div>
      {!isAccessory && (
        <select
          disabled={locked}
          value={line.delivery}
          aria-label={t("wishlist.delivery.label")}
          onChange={(event) => {
            const delivery = toDelivery(event.target.value);
            if (delivery) {
              onBulk(ids, { delivery });
            }
          }}
          className={WISHLIST_INPUT_CLASS}
        >
          {line.delivery === "ANY" && (
            <option value="ANY" disabled>
              {t("wishlist.delivery.ANY")}
            </option>
          )}
          {sortAlphabetically(CHOSEN_DELIVERIES, (delivery) => t(`wishlist.delivery.${delivery}`), i18n.language).map((delivery) => (
            <option key={delivery} value={delivery}>
              {t(`wishlist.delivery.${delivery}`)}
            </option>
          ))}
        </select>
      )}
      <select
        disabled={locked}
        value={line.status}
        aria-label={t("wishlist.statusLabel")}
        onChange={(event) => {
          const status = toStatus(event.target.value);
          if (status) {
            onBulk(ids, { status });
          }
        }}
        className={WISHLIST_INPUT_CLASS}
      >
        {line.status === "MIXED" && (
          <option value="MIXED" disabled>
            {t("wishlist.order.statusMixed")}
          </option>
        )}
        {STATUS_ORDER.map((status) => (
          <option key={status} value={status}>
            {t(`wishlist.status.${status}`)}
          </option>
        ))}
      </select>
    </li>
  );
}
