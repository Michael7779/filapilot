import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  groupWishlistByManufacturer,
  type BambuShopState,
  undecidedDeliveryIds,
  type Material,
  type WishlistChosenDelivery,
  type WishlistItem,
  type WishlistOrderCost,
  type WishlistStatus,
  type WishlistStockResult
} from "@filapilot/shared";
import { accessoryShopPrice } from "../lib/wishlistAvailability.js";
import { WishlistDeliveryDialog } from "./WishlistDeliveryDialog.js";
import { WishlistGroupCosts } from "./WishlistGroupCosts.js";
import { WishlistOrderLineRow } from "./WishlistOrderLineRow.js";
import { WishlistStockModal } from "./WishlistStockModal.js";

export interface BulkPatch {
  status?: WishlistStatus;
  inOrder?: boolean;
  unitPriceCents?: number | null;
  delivery?: WishlistChosenDelivery;
}

interface WishlistOrderViewProps {
  // Schon gefilterte Eintraege (Suche/Filter der Seite)
  items: readonly WishlistItem[];
  costs: readonly WishlistOrderCost[];
  materials: readonly Material[];
  // Stand der Lieferbarkeit im Shop (Preisvorschlag fuer Zubehoer); ohne ihn gibt es keinen
  shop: BambuShopState | null;
  canEdit: (item: WishlistItem) => boolean;
  // Sammelbestellung bei einer Verbindung: was man aendern darf, ob Versand und Bestand dazugehoeren
  canManage?: (item: WishlistItem) => boolean;
  canManageCosts?: boolean;
  canStock?: boolean;
  onBulk: (ids: string[], patch: BulkPatch) => void;
  onCosts: (manufacturerId: string, shippingCents: number, discountCents: number) => void;
  // Aus Wuenschen der Bestellliste wurden Spulen im Bestand angelegt (oder es wurde nichts angelegt)
  onStocked: (result: WishlistStockResult) => void;
  onEdit: (item: WishlistItem) => void;
  onRemove: (item: WishlistItem) => void;
}

// Richtpreis des Materials als Preisvorschlag: Nachfuellung kostet weniger als Filament mit Spule; bei "egal" gilt der Spulenpreis.
function suggestedPrice(material: Material | undefined, delivery: WishlistItem["delivery"]): number | null {
  if (!material) {
    return null;
  }
  return (delivery === "REFILL" ? material.priceRefillCents : material.priceWithSpoolCents) ?? null;
}

const GROUP_BUTTON_CLASS = "rounded-lg border border-[var(--color-border)] px-2.5 py-1 text-xs font-medium disabled:opacity-40";

// Bestellliste der Sammelbestellung: alle Wuensche aller Nutzer, nach Hersteller gruppiert, gleiche Wuensche zu einer
// Position zusammengefasst. Per Checkbox waehlt man aus, was wirklich bestellt wird; der Status ist derselbe wie in der
// Wunschliste (eine Aenderung gilt fuer beide Ansichten).
const everyItem = (): boolean => true;

export function WishlistOrderView(props: WishlistOrderViewProps): React.JSX.Element {
  const { items, costs, materials, shop, canEdit, onBulk, onCosts, onStocked, onEdit, onRemove } = props;
  const { canManage = everyItem, canManageCosts = true, canStock = true } = props;
  const { t, i18n } = useTranslation();
  const [onlySelected, setOnlySelected] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const stockable = items.filter((item) => item.kind === "FILAMENT" && item.inOrder && !item.stockedAt).length;
  // Aufnehmen in die Bestellliste, wartet auf die Antwort "Spule oder Nachfuellung?" (nur wenn Wuensche noch auf "egal" stehen)
  const [pending, setPending] = useState<{ ids: string[]; patch: BulkPatch; undecided: string[] } | null>(null);

  function requestBulk(ids: string[], patch: BulkPatch): void {
    const undecided = patch.inOrder === true && patch.delivery === undefined ? undecidedDeliveryIds(items, ids) : [];
    if (undecided.length > 0) {
      setPending({ ids, patch, undecided });
      return;
    }
    onBulk(ids, patch);
  }

  // Die gewaehlte Lieferform gilt nur fuer die Wuensche auf "egal"; die anderen behalten ihre eigene.
  function chooseDelivery(delivery: WishlistChosenDelivery): void {
    if (!pending) {
      return;
    }
    const undecided = new Set(pending.undecided);
    onBulk(pending.undecided, { ...pending.patch, delivery });
    const rest = pending.ids.filter((id) => !undecided.has(id));
    if (rest.length > 0) {
      onBulk(rest, pending.patch);
    }
    setPending(null);
  }

  const shown = onlySelected ? items.filter((item) => item.inOrder) : items;
  const groups = groupWishlistByManufacturer(shown, i18n.language);
  const lines = groups.flatMap((group) => group.lines);
  const selectedPositions = lines.filter((line) => line.selection !== "none").length;
  const selectedQuantity = groups.reduce((sum, group) => sum + group.selectedQuantity, 0);

  return (
    <div className="flex flex-col gap-4">
      {stockOpen && (
        <WishlistStockModal
          onClose={() => setStockOpen(false)}
          onDone={(result) => {
            setStockOpen(false);
            onStocked(result);
          }}
        />
      )}
      {pending && <WishlistDeliveryDialog count={pending.undecided.length} onChoose={chooseDelivery} onClose={() => setPending(null)} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{t("wishlist.order.summary", { positions: selectedPositions, spools: selectedQuantity })}</p>
          <p className="text-xs text-[var(--color-text-muted)]">{t("wishlist.order.hint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canStock && stockable > 0 && (
            <button type="button" onClick={() => setStockOpen(true)} className="rounded-lg border px-3 py-1.5 text-sm font-medium" style={{ color: "var(--accent)", borderColor: "var(--accent)" }}>
              {t("wishlist.stock.button", { count: stockable })}
            </button>
          )}
          <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
            <input type="checkbox" checked={onlySelected} onChange={(event) => setOnlySelected(event.target.checked)} />
            {t("wishlist.order.onlySelected")}
          </label>
        </div>
      </div>

      {groups.length === 0 && (
        <p className="text-sm text-[var(--color-text-secondary)]">{onlySelected ? t("wishlist.order.noneSelected") : t("wishlist.empty")}</p>
      )}

      {groups.map((group) => {
        const manageable = group.items.filter(canManage);
        const selected = manageable.filter((item) => item.inOrder);
        const unselectedIds = manageable.filter((item) => !item.inOrder).map((item) => item.id);
        const toOrderIds = selected.filter((item) => item.status !== "ORDERED").map((item) => item.id);
        const toDoneIds = selected.filter((item) => item.status !== "DONE").map((item) => item.id);
        const selectedLines = group.lines.filter((line) => line.selection !== "none").length;
        return (
          <section key={group.manufacturerId ?? "none"} className="flex flex-col gap-2" aria-label={group.manufacturerName ?? t("wishlist.order.noManufacturer")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold">{group.manufacturerName ?? t("wishlist.order.noManufacturer")}</h3>
                <p className="text-xs text-[var(--color-text-muted)]">
                  {t("wishlist.order.groupSummary", { selected: selectedLines, total: group.lines.length, spools: group.selectedQuantity })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={unselectedIds.length === 0} onClick={() => requestBulk(unselectedIds, { inOrder: true })} className={GROUP_BUTTON_CLASS}>
                  {t("wishlist.order.selectAll")}
                </button>
                <button type="button" disabled={selected.length === 0} onClick={() => onBulk(selected.map((item) => item.id), { inOrder: false })} className={GROUP_BUTTON_CLASS}>
                  {t("wishlist.order.selectNone")}
                </button>
                <button type="button" disabled={toOrderIds.length === 0} onClick={() => onBulk(toOrderIds, { status: "ORDERED" })} className={GROUP_BUTTON_CLASS}>
                  {t("wishlist.order.markOrdered")}
                </button>
                <button type="button" disabled={toDoneIds.length === 0} onClick={() => onBulk(toDoneIds, { status: "DONE" })} className={GROUP_BUTTON_CLASS}>
                  {t("wishlist.order.markDone")}
                </button>
              </div>
            </div>
            {canManageCosts && group.manufacturerId && group.selectedCount > 0 && (
              <WishlistGroupCosts
                cost={costs.find((entry) => entry.manufacturerId === group.manufacturerId)}
                onSave={(shipping, discount) => onCosts(group.manufacturerId ?? "", shipping, discount)}
              />
            )}
            <ul className="flex flex-col gap-2">
              {group.lines.map((line) => (
                <WishlistOrderLineRow
                  key={line.key}
                  line={line}
                  canEdit={canEdit}
                  canManage={canManage}
                  suggestionCents={line.kind === "ACCESSORY" ? accessoryShopPrice(line.items, shop) : suggestedPrice(materials.find((material) => material.id === line.items[0]?.materialId), line.delivery)}
                  onBulk={requestBulk}
                  onEdit={onEdit}
                  onRemove={onRemove}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
