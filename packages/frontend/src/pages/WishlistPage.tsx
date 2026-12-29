import { WishlistTabBar, type WishlistTab } from "../components/WishlistTabBar.js";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  EMPTY_WISHLIST_FILTER,
  type BambuShopState,
  type OrderImportResult,
  filterWishlistItems,
  type Material,
  type WishlistFilter,
  type WishlistItem,
  type WishlistOrderCost,
  type WishlistStatus,
  type WishlistStockResult
} from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { deliverableWishes, shopInfoOfItem } from "../lib/wishlistAvailability.js";
import { STATUS_ORDER } from "../lib/wishlistStatus.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useGroupOrder, type GroupOrder } from "../hooks/useGroupOrder.js";
import { GroupOrderBar } from "../components/groupOrder/GroupOrderBar.js";
import { WishlistGroupDialogs, type GroupDialog } from "../components/groupOrder/WishlistGroupDialogs.js";
import { WishlistClearActions } from "../components/WishlistClearActions.js";
import { WishlistAvailabilityBar } from "../components/WishlistAvailabilityBar.js";
import { WishlistFilterBar } from "../components/WishlistFilterBar.js";
import { WishlistForm } from "../components/WishlistForm.js";
import { WishlistItemRow } from "../components/WishlistItemRow.js";
import { WishlistOrderImportModal } from "../components/WishlistOrderImportModal.js";
import { WishlistOrderView, type BulkPatch } from "../components/WishlistOrderView.js";
import { WishlistSettlementView } from "../components/WishlistSettlementView.js";


// Ersetzt die Nebenkosten eines Herstellers in der Liste (oder fuegt sie hinzu)
function withCost(costs: readonly WishlistOrderCost[], saved: WishlistOrderCost): WishlistOrderCost[] {
  return [...costs.filter((entry) => entry.manufacturerId !== saved.manufacturerId), saved];
}

// Instanzweite Wunschliste fuer eine Sammelbestellung: jeder sieht, wer was hinzugefuegt hat, und kann den
// Status setzen; Titel/Notiz/Menge aendern oder loeschen darf nur, wer den Eintrag hinzugefuegt hat, oder ein Admin.
// Die Bestellliste ist dieselbe Liste, nach Hersteller gruppiert, mit Auswahl (inOrder) fuer die tatsaechliche Bestellung.
export function WishlistPage(): React.JSX.Element {
  const order = useGroupOrder("filamentOrder");
  // Je Liste neu aufgebaut, damit nichts von der anderen stehen bleibt
  return <WishlistContent key={order.group?.connectionId ?? "own"} order={order} />;
}

function WishlistContent({ order }: { order: GroupOrder }): React.JSX.Element {
  const { t } = useTranslation();
  // Sammelbestellung bei einer Verbindung: man ist dort Gast, mit oder ohne "mitverwalten"
  const group = order.group;
  const [groupDialog, setGroupDialog] = useState<GroupDialog>(null);
  const user = useAuthStore((state) => state.user);
  const [items, setItems] = useState<WishlistItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<WishlistItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [tab, setTab] = useState<WishlistTab>("list");
  const [filter, setFilter] = useState<WishlistFilter>(EMPTY_WISHLIST_FILTER);
  const [costs, setCosts] = useState<WishlistOrderCost[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [shop, setShop] = useState<BambuShopState | null>(null);
  const [shopBusy, setShopBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  async function load(): Promise<void> {
    try {
      const [loadedItems, loadedCosts] = await Promise.all([apiRequest<WishlistItem[]>("/wishlist"), apiRequest<WishlistOrderCost[]>("/wishlist/costs")]);
      setItems(loadedItems);
      setCosts(loadedCosts);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("wishlist.loadFailed"));
    }
  }

  useEffect(() => {
    void load();
    // Richtpreise der Materialien als Preisvorschlag in der Bestellliste; ohne sie geht es einfach ohne Vorschlag
    apiRequest<Material[]>("/materials").then(setMaterials).catch(() => setMaterials([]));
    // Stand der Lieferbarkeit im Bambu-Shop (ohne Abfrage beim Shop); ohne ihn zeigt die Liste einfach keine Marken
    apiRequest<BambuShopState>("/wishlist/availability").then(setShop).catch(() => setShop(null));
  }, []);

  const isAdmin = !group && user?.role === "ADMIN";
  const manages = !group || group.me.filamentOrderManage;

  function canEditContent(item: WishlistItem): boolean {
    return isAdmin || (group ? group.me.userId : user?.id) === item.addedByUserId;
  }

  // Status, Auswahl und Preis: Gaeste ohne "mitverwalten" nur bei eigenen Wuenschen
  function canManage(item: WishlistItem): boolean {
    return manages || group?.me.userId === item.addedByUserId;
  }

  // Fehler bei Aktionen anzeigen statt sie zu verschlucken
  async function guarded(action: () => Promise<void>): Promise<void> {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("wishlist.saveFailed"));
    }
  }

  function replaceItem(updated: WishlistItem): void {
    setItems((current) => current?.map((entry) => (entry.id === updated.id ? updated : entry)) ?? null);
  }

  async function patchItem(item: WishlistItem, patch: { status?: WishlistStatus }): Promise<void> {
    await guarded(async () => {
      replaceItem(await apiRequest<WishlistItem>(`/wishlist/${item.id}`, { method: "PATCH", body: JSON.stringify(patch) }));
    });
  }

  async function bulk(ids: string[], patch: BulkPatch): Promise<void> {
    await guarded(async () => {
      await apiRequest("/wishlist/bulk", { method: "PATCH", body: JSON.stringify({ ids, ...patch }) });
      await load();
    });
  }

  async function saveCosts(manufacturerId: string, shippingCents: number, discountCents: number): Promise<void> {
    await guarded(async () => {
      const saved = await apiRequest<WishlistOrderCost>(`/wishlist/costs/${manufacturerId}`, {
        method: "PUT",
        body: JSON.stringify({ shippingCents, discountCents })
      });
      setCosts((current) => withCost(current, saved));
    });
  }

  async function handleStocked(result: WishlistStockResult): Promise<void> {
    setNotice(
      result.skipped.length > 0
        ? t("wishlist.stock.doneSkipped", { created: result.created, skipped: result.skipped.length })
        : t("wishlist.stock.done", { created: result.created })
    );
    await load();
  }

  // Fragt den Bambu-Shop ab (der Server begrenzt auf eine Runde pro Minute) und zeigt danach den neuen Stand
  async function checkShop(): Promise<void> {
    setShopBusy(true);
    setNotice(null);
    await guarded(async () => {
      const result = await apiRequest<{ started: boolean; failed: number; state: BambuShopState }>("/wishlist/availability/refresh", { method: "POST", body: JSON.stringify({}) });
      setShop(result.state);
      if (!result.started) {
        setNotice(t("wishlist.availability.tooSoon"));
      } else {
        setNotice(result.failed > 0 ? t("wishlist.availability.checkedSome", { count: result.failed }) : t("wishlist.availability.checkedDone"));
      }
    });
    setShopBusy(false);
  }

  async function takeOverDeliverable(ids: string[]): Promise<void> {
    setNotice(null);
    await bulk(ids, { inOrder: true });
    setNotice(t("wishlist.availability.takenOver", { count: ids.length }));
  }

  async function handleImported(result: OrderImportResult): Promise<void> {
    setImportOpen(false);
    setNotice(t("wishlist.orderImport.done", { matched: result.matched, created: result.created }));
    await load();
  }

  async function handleCompleted(deleted: number): Promise<void> {
    setNotice(t("wishlist.complete.done", { count: deleted }));
    await load();
  }

  function startAdd(): void {
    setEditing(null);
    setFormOpen(true);
  }

  function startEdit(item: WishlistItem): void {
    setEditing(item);
    setFormOpen(true);
  }

  function closeForm(): void {
    setFormOpen(false);
    setEditing(null);
  }

  async function remove(item: WishlistItem): Promise<void> {
    if (!window.confirm(t("wishlist.confirmDelete", { title: item.title }))) {
      return;
    }
    await guarded(async () => {
      await apiRequest(`/wishlist/${item.id}`, { method: "DELETE" });
      await load();
    });
  }

  // Die Rueckfrage stellt WishlistClearActions
  async function clearList(path: "done" | "all"): Promise<void> {
    setNotice(null);
    await guarded(async () => {
      await apiRequest(`/wishlist/${path}`, { method: "DELETE" });
      await load();
    });
  }

  const visible = items ? filterWishlistItems(items, filter) : [];
  const sorted = [...visible].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status));
  const doneCount = items ? items.filter((item) => item.status === "DONE").length : 0;
  const orderCount = items ? items.filter((item) => item.inOrder).length : 0;
  const deliverable = items ? deliverableWishes(items, shop) : { ready: [], undecided: 0 };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">{t("wishlist.title")}</h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.hint")}</p>
      </div>

      <GroupOrderBar
        order={order}
        action={{ label: t(group ? "groupOrder.takeover" : "groupOrder.sendAction"), onClick: () => setGroupDialog(group ? "takeover" : "send") }}
      />

      <WishlistTabBar tab={tab} setTab={setTab} orderCount={orderCount} startAdd={startAdd} />

      {formOpen && <WishlistForm ownOnly={group !== null} editing={editing} onSaved={async () => { closeForm(); await load(); }} onClose={closeForm} />}

      {items && items.length > 0 && tab !== "settlement" && <WishlistFilterBar items={items} filter={filter} onChange={setFilter} />}

      {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
      {notice && <p className="text-sm text-[var(--color-success)]">{notice}</p>}
      {!items && !error && <p className="text-sm text-[var(--color-text-secondary)]">{t("common.loading")}</p>}
      {items && items.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.empty")}</p>}
      {items && items.length > 0 && tab !== "settlement" && visible.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">{t("wishlist.filter.noMatch")}</p>}

      {!group && tab === "list" && items && items.length > 0 && (
        <WishlistAvailabilityBar
          state={shop}
          busy={shopBusy}
          readyCount={deliverable.ready.length}
          undecidedCount={deliverable.undecided}
          onCheck={() => void checkShop()}
          onTakeOver={() => void takeOverDeliverable(deliverable.ready)}
        />
      )}

      {tab === "list" && (
        <WishlistClearActions
          isAdmin={isAdmin}
          total={items?.length ?? 0}
          done={manages ? doneCount : 0}
          onClearDone={() => void clearList("done")}
          onClearAll={() => void clearList("all")}
        />
      )}

      {tab === "list" && sorted.length > 0 && (
        <ul className="flex flex-col gap-2">
          {sorted.map((item) => (
            <WishlistItemRow
              key={item.id}
              item={item}
              canEdit={canEditContent(item)}
              canManage={canManage(item)}
              showInOrderBadge
              shopInfo={shopInfoOfItem(item, shop)}
              onStatus={(entry, status) => void patchItem(entry, { status })}
              onEdit={startEdit}
              onRemove={(entry) => void remove(entry)}
            />
          ))}
        </ul>
      )}

      {!group && tab === "order" && (
        <button type="button" onClick={() => setImportOpen(true)} className="self-start rounded-lg border px-3 py-1.5 text-sm font-medium" style={{ color: "var(--accent)", borderColor: "var(--accent)" }}>
          {t("wishlist.orderImport.button")}
        </button>
      )}
      {importOpen && <WishlistOrderImportModal onClose={() => setImportOpen(false)} onDone={(result) => void handleImported(result)} />}

      {tab === "order" && visible.length > 0 && (
        <WishlistOrderView
          items={visible}
          costs={costs}
          materials={materials}
          shop={shop}
          canEdit={canEditContent}
          canManage={canManage}
          canManageCosts={manages}
          canStock={!group}
          onCosts={(manufacturerId, shipping, discount) => void saveCosts(manufacturerId, shipping, discount)}
          onStocked={(result) => void handleStocked(result)}
          onBulk={(ids, patch) => void bulk(ids, patch)}
          onEdit={startEdit}
          onRemove={(item) => void remove(item)}
        />
      )}

      {tab === "settlement" && items && (
        <WishlistSettlementView
          items={items}
          costs={costs}
          actions={group ? undefined : { isAdmin, onStocked: (result) => void handleStocked(result), onCompleted: (deleted) => void handleCompleted(deleted) }}
        />
      )}
      <WishlistGroupDialogs dialog={groupDialog} order={order} items={items ?? []} onClose={() => setGroupDialog(null)} onDone={() => void load()} />
    </div>
  );
}
