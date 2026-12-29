import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isColorOfferedByCatalog, type WishlistItem, type WishlistShopInfo, type WishlistStatus } from "@filapilot/shared";
import { formatEuro } from "../lib/formatEuro.js";
import { STATUS_ORDER, STATUS_STYLE } from "../lib/wishlistStatus.js";
import { ColorDot } from "./SpoolViews.js";
import { WISHLIST_INPUT_CLASS } from "./wishlistFormParts.js";
import { WishlistAvailabilityBadge } from "./WishlistAvailabilityBadge.js";
import { WishlistDeliveryBadge } from "./WishlistDeliveryBadge.js";
import { WishlistAccessoryTag } from "./WishlistAccessoryTag.js";

interface WishlistItemRowProps {
  item: WishlistItem;
  canEdit: boolean;
  // false: der Status ist nur zu sehen (fremder Wunsch in der Sammelbestellung bei einer Verbindung)
  canManage?: boolean;
  // Optionales Element vor dem Inhalt, z.B. die Auswahl-Checkbox der Bestellliste
  leading?: ReactNode;
  // Zeigt in der Wunschliste, dass der Eintrag zur Bestellliste gehoert
  showInOrderBadge?: boolean;
  // Angaben aus dem Bambu-Shop: Lieferbarkeit, Link, Termin der Wiederverfuegbarkeit (ohne Angabe oder UNKNOWN: keine Marke)
  shopInfo?: WishlistShopInfo;
  // Zusatz unter den Angaben, z.B. das Preisfeld der Bestellliste
  extra?: ReactNode;
  onStatus: (item: WishlistItem, status: WishlistStatus) => void;
  onEdit: (item: WishlistItem) => void;
  onRemove: (item: WishlistItem) => void;
}

function toStatus(value: string): WishlistStatus {
  return STATUS_ORDER.find((status) => status === value) ?? "OPEN";
}

// Eine Zeile der Wunsch- bzw. Bestellliste; beide Ansichten zeigen denselben Eintrag und denselben Status.
export function WishlistItemRow({ item, canEdit, canManage = true, leading, showInOrderBadge, shopInfo, extra, onStatus, onEdit, onRemove }: WishlistItemRowProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--color-border)] bg-white p-3">
      {leading}
      <div className="min-w-48 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">
            <span className="mr-1 tabular-nums">{item.quantity}x</span>
            {item.title}
          </span>
          <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ backgroundColor: STATUS_STYLE[item.status].bg, color: STATUS_STYLE[item.status].fg }}>
            {t(`wishlist.status.${item.status}`)}
          </span>
          {item.kind === "ACCESSORY" ? <WishlistAccessoryTag shopUrl={item.shopUrl} /> : <WishlistDeliveryBadge delivery={item.delivery} warnIfAny={item.inOrder} />}
          {shopInfo && <WishlistAvailabilityBadge availability={shopInfo.availability} href={shopInfo.url} />}
          {shopInfo?.restockAt && (
            <span className="text-xs text-[var(--color-text-muted)]">
              {t("wishlist.availability.restock", { date: new Date(shopInfo.restockAt).toLocaleDateString(i18n.language) })}
            </span>
          )}
          {shopInfo?.priceCents != null && (
            <span className="text-xs text-[var(--color-text-muted)]">{t("wishlist.accessory.shopPrice", { price: formatEuro(shopInfo.priceCents, i18n.language) })}</span>
          )}
          {shopInfo?.needsVariant && <span className="text-xs text-[var(--color-warning)]">{t("wishlist.accessory.pickVariant")}</span>}
          {item.stockedAt && (
            <span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ backgroundColor: "var(--color-accent-bg)", color: "var(--accent)" }}>
              {t("wishlist.stock.stocked")}
            </span>
          )}
          {showInOrderBadge && item.inOrder && (
            <span className="rounded-full border px-2 py-0.5 text-xs font-medium" style={{ borderColor: "var(--accent)", color: "var(--accent)" }}>
              {t("wishlist.inOrder")}
            </span>
          )}
        </div>
        {(item.manufacturerName || item.materialName || item.colorName) && (
          <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
            {item.colorHex && <ColorDot hex={item.colorHex} size="h-3 w-3" />}
            {[item.manufacturerName, item.materialName, item.colorName].filter(Boolean).join(" · ")}
          </div>
        )}
        {item.colorName && !isColorOfferedByCatalog(item.manufacturerName, item.materialName, item.colorName) && (
          <div className="text-xs text-[var(--color-warning)]">{t("wishlist.colorNotOffered", { material: item.materialName ?? "", color: item.colorName })}</div>
        )}
        {item.note && <div className="text-sm text-[var(--color-text-secondary)]">{item.note}</div>}
        <div className="text-xs text-[var(--color-text-muted)]">
          {t("wishlist.addedBy", { name: item.addedByName, date: new Date(item.createdAt).toLocaleDateString(i18n.language) })}
          {item.updatedByName && item.updatedByName !== item.addedByName ? ` · ${t("wishlist.updatedBy", { name: item.updatedByName })}` : ""}
        </div>
        {extra}
      </div>
      <select
        disabled={!canManage}
        value={item.status}
        aria-label={t("wishlist.statusLabel")}
        onChange={(event) => onStatus(item, toStatus(event.target.value))}
        className={WISHLIST_INPUT_CLASS}
      >
        {STATUS_ORDER.map((status) => (
          <option key={status} value={status}>
            {t(`wishlist.status.${status}`)}
          </option>
        ))}
      </select>
      {canEdit && (
        <div className="flex gap-2 text-xs font-medium">
          <button type="button" onClick={() => onEdit(item)} style={{ color: "var(--accent)" }}>
            {t("common.edit")}
          </button>
          <button type="button" onClick={() => onRemove(item)} className="text-[var(--color-danger)]">
            {t("common.delete")}
          </button>
        </div>
      )}
    </li>
  );
}
