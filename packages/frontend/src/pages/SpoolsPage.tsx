import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  EMPTY_SPOOL_FILTER,
  LOW_STOCK_THRESHOLD_RATIO,
  filterSpools,
  catalogColorFor,
  isSpoolOnWishlist,
  isFilterActive,
  sortSpools,
  sortSpoolsByColumn,
  type SpoolColumnSort,
  type SpoolFilter,
  type SpoolPriceSuggestion,
  type SpoolSortColumn,
  type SpoolSortKey
} from "@filapilot/shared";
import type {
  CreateManufacturerInput,
  CreateMaterialInput,
  CreateSpoolInput,
  CustomFieldDefinition,
  Manufacturer,
  Material,
  SpoolWithRelations,
  WishlistDelivery
} from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { downloadFile } from "../lib/download.js";
import { SpoolFormModal } from "../components/SpoolFormModal.js";
import { BulkSpoolModal } from "../components/BulkSpoolModal.js";
import { SpoolFilterBar } from "../components/SpoolFilterBar.js";
import { SpoolOpenedTabs, spoolTabPanelId } from "../components/SpoolOpenedTabs.js";
import { useSpoolOpenedTabs } from "../hooks/useSpoolOpenedTabs.js";
import { BambuSyncQuestionsModal } from "../components/BambuSyncQuestionsModal.js";
import { BambuSyncStatus } from "../components/BambuSyncStatus.js";
import { SpoolCleanup } from "../components/SpoolCleanup.js";
import { SpoolBulkEdit } from "../components/SpoolBulkEdit.js";
import { knownLocations } from "../lib/spoolFields.js";
import { ListView } from "../components/SpoolListView.js";
import { CompactView, StandardView, SwatchView } from "../components/SpoolViews.js";
import { SpoolDensitySwitch, SpoolPager, SpoolPageSizeSelect, SpoolViewSwitch } from "../components/SpoolViewControls.js";
import { useSpoolPreferences } from "../hooks/useSpoolPreferences.js";
import { useSpoolDensity } from "../hooks/useSpoolDensity.js";
import { useSpoolJump } from "../hooks/useSpoolJump.js";
import { useWishlistItems } from "../hooks/useWishlistItems.js";
import { SpoolLabelModal } from "../components/SpoolLabelModal.js";
import { SpoolHistoryModal } from "../components/SpoolHistoryModal.js";
import { SpoolDryingModal } from "../components/SpoolDryingModal.js";
import { SpoolWeighModal } from "../components/SpoolWeighModal.js";
import { BambuImportModal } from "../components/BambuImportModal.js";
import { SpoolmanImportModal } from "../components/SpoolmanImportModal.js";
import type { BambuConnectionInfo, BambuSyncQuestion, BambuSyncSummary } from "@filapilot/shared";
import { useCurrentInventory } from "../hooks/useCurrentInventory.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";
import {
  fetchSpoolFormDefaults,
  removeSpoolPhoto,
  uploadSpoolPhoto,
  type PhotoChange
} from "../lib/spoolPhoto.js";

// Die Lieferform kennt man nur bei einer ungeoeffneten Spule; bei einer angebrochenen bleibt sie offen (egal).
function wishlistDeliveryOf(spool: SpoolWithRelations): WishlistDelivery {
  if (spool.openedAt !== null) {
    return "ANY";
  }
  return spool.isRefill ? "REFILL" : "SPOOL";
}

export function SpoolsPage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  // Ein Link von aussen (z.B. "Braucht Aufmerksamkeit" auf dem Dashboard) kann einen Startfilter mitgeben
  // (location.state.presetFilter) - nur beim ersten Rendern gelesen, kein Zurueckschreiben in die History.
  const location = useLocation();
  const [filter, setFilterState] = useState<SpoolFilter>(() => {
    const preset = (location.state as { presetFilter?: Partial<SpoolFilter> } | null)?.presetFilter;
    return preset ? { ...EMPTY_SPOOL_FILTER, ...preset } : EMPTY_SPOOL_FILTER;
  });
  const setFilter = (next: SpoolFilter): void => {
    setFilterState(next);
    setPage(1);
  };
  const [sort, setSort] = useState<SpoolSortKey>("name");
  // Sortierung per Klick auf eine Spaltenueberschrift (nur Listenansicht); hat Vorrang vor dem Sortier-Dropdown.
  const [columnSort, setColumnSort] = useState<SpoolColumnSort | null>(null);
  const [page, setPage] = useState(1);
  const resetPage = useCallback((): void => setPage(1), []);
  const { view, pageSize, setView, setPageSize } = useSpoolPreferences();
  const { density, setDensity } = useSpoolDensity();
  const { items: wishlistItems, reload: reloadWishlist } = useWishlistItems();
  const activeColumnSort = view === "list" ? columnSort : null;
  const handleColumnSort = (column: SpoolSortColumn): void => {
    setColumnSort((current) => ({ column, direction: current?.column === column && current.direction === "asc" ? "desc" : "asc" }));
    setPage(1);
  };
  const [spools, setSpools] = useState<SpoolWithRelations[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [editingSpool, setEditingSpool] = useState<SpoolWithRelations | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [labelSpool, setLabelSpool] = useState<SpoolWithRelations | null>(null);
  const [historySpool, setHistorySpool] = useState<SpoolWithRelations | null>(null);
  const [dryingSpool, setDryingSpool] = useState<SpoolWithRelations | null>(null);
  const [weighSpool, setWeighSpool] = useState<SpoolWithRelations | null>(null);
  const [spoolmanImportOpen, setSpoolmanImportOpen] = useState(false);
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const { selectedId, isAll, canEdit, isOwner, inventory } = useCurrentInventory();
  const [connection, setConnection] = useState<BambuConnectionInfo | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  // Neue Cloud-Spulen, bei denen nachgefragt wird, ob sie zu einer ungeoeffneten Spule im Bestand gehoeren (mit dem Lager, zu dem sie gehoeren)
  const [syncQuestions, setSyncQuestions] = useState<{ inventoryId: string; questions: BambuSyncQuestion[] } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const inventories = useInventoryStore((state) => state.inventories);
  const editableInventories = inventories.filter((inventory) => inventory.role === "OWNER" || inventory.role === "EDITOR");
  const [photoUploadEnabled, setPhotoUploadEnabled] = useState(false);
  const [defaultManufacturerId, setDefaultManufacturerId] = useState<string | null>(null);
  const [priceSuggestions, setPriceSuggestions] = useState<SpoolPriceSuggestion[]>([]);

  // silent: im Hintergrund nachladen, ohne die Seite (und einen offenen Dialog) durch die Ladeanzeige zu ersetzen
  const load = useCallback(async (silent = false) => {
    if (!selectedId) {
      return;
    }
    if (!silent) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const [spoolsData, materialsData, manufacturersData, customFieldsData, formDefaults, suggestionsData] = await Promise.all([
        apiRequest<SpoolWithRelations[]>(`/spools?inventoryId=${selectedId}&archived=${showArchived ? "include" : "exclude"}`),
        apiRequest<Material[]>("/materials"),
        apiRequest<Manufacturer[]>("/manufacturers"),
        apiRequest<CustomFieldDefinition[]>("/custom-field-definitions"),
        fetchSpoolFormDefaults(),
        apiRequest<SpoolPriceSuggestion[]>("/spools/price-suggestions")
      ]);
      setPriceSuggestions(suggestionsData);
      setPhotoUploadEnabled(formDefaults.photoUploadEnabled);
      setDefaultManufacturerId(formDefaults.defaultManufacturerId);
      setSpools(spoolsData);
      setMaterials(materialsData);
      setManufacturers(manufacturersData);
      setCustomFieldDefinitions(customFieldsData);
    } catch (err) {
      setLoadError(err instanceof ApiRequestError ? err.message : t("spools.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [t, selectedId, showArchived]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadConnection = useCallback(async () => {
    if (!selectedId || selectedId === "all") {
      setConnection(null);
      return;
    }
    try {
      setConnection(await apiRequest<BambuConnectionInfo>(`/inventories/${selectedId}/bambu-import/connection`));
    } catch {
      setConnection(null);
    }
  }, [selectedId]);

  useEffect(() => {
    void loadConnection();
  }, [loadConnection]);

  async function handleExport(format: "csv" | "json" | "xlsx"): Promise<void> {
    if (!selectedId) {
      return;
    }
    setExporting(true);
    setExportError(null);
    try {
      const archivedParam = showArchived ? "include" : "exclude";
      await downloadFile(
        `/spools/export?inventoryId=${selectedId}&archived=${archivedParam}&format=${format}`,
        `filapilot-spulen.${format}`
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : t("spools.export.failed"));
    } finally {
      setExporting(false);
    }
  }

  async function handleAddToWishlist(spool: SpoolWithRelations): Promise<void> {
    setActionNotice(null);
    try {
      // Gibt es die Farbe der Spule beim Hersteller unter anderem Namen (z.B. altes "Schwarz" = "Anthrazit"), kommt der Name aus dessen Liste
      const catalogColor = catalogColorFor(spool.manufacturerName, spool.materialName, { name: spool.colorName, hex: spool.colorHex });
      const colorName = catalogColor?.name ?? spool.colorName;
      await apiRequest("/wishlist", {
        method: "POST",
        body: JSON.stringify({
          title: `${spool.manufacturerName} ${spool.materialName} ${colorName}`,
          manufacturerId: spool.manufacturerId,
          materialId: spool.materialId,
          colorName,
          colorHex: catalogColor?.hex ?? spool.colorHex,
          // Die Lieferform kennt man nur bei einer ungeoeffneten Spule; bei einer angebrochenen bleibt sie offen
          delivery: wishlistDeliveryOf(spool)
        })
      });
      setActionNotice(t("spools.addedToWishlist"));
      await reloadWishlist();
    } catch (err) {
      setActionNotice(err instanceof ApiRequestError ? err.message : t("spools.addToWishlistFailed"));
    }
  }

  // Ergebnis eines Abgleichs anzeigen; gibt es Rueckfragen, oeffnet sich der Dialog dazu (Antwort = erneuter Abgleich mit den Entscheidungen).
  async function showSyncResult(inventoryId: string, result: BambuSyncSummary): Promise<void> {
    setSyncQuestions(result.pending.length > 0 ? { inventoryId, questions: result.pending } : null);
    setSyncNotice(
      t("bambu.syncResult", { created: result.created, updated: result.updated, archived: result.archived, restored: result.restored }) +
        (result.linked > 0 ? " " + t("bambu.linked", { count: result.linked }) : "") +
        (result.pending.length > 0 ? " " + t("bambu.syncPending", { count: result.pending.length }) : "") +
        (result.archiveBlocked ? " " + t("bambu.syncBlocked") : "")
    );
    await load(true);
    await loadConnection();
  }

  async function handleSync(): Promise<void> {
    if (!selectedId) {
      return;
    }
    setSyncing(true);
    setSyncNotice(null);
    try {
      await showSyncResult(selectedId, await apiRequest<BambuSyncSummary>(`/inventories/${selectedId}/bambu-import/sync`, { method: "POST" }));
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : t("bambu.failed"));
      await loadConnection();
    } finally {
      setSyncing(false);
    }
  }

  function openCreate(): void {
    setEditingSpool(null);
    setModalOpen(true);
  }

  function openEdit(spool: SpoolWithRelations): void {
    setEditingSpool(spool);
    setModalOpen(true);
  }

  async function handleCreateMaterial(input: CreateMaterialInput): Promise<Material> {
    const created = await apiRequest<Material>("/materials", {
      method: "POST",
      body: JSON.stringify(input)
    });
    setMaterials((current) => [...current, created]);
    return created;
  }

  async function handleCreateManufacturer(input: CreateManufacturerInput): Promise<Manufacturer> {
    const created = await apiRequest<Manufacturer>("/manufacturers", {
      method: "POST",
      body: JSON.stringify(input)
    });
    setManufacturers((current) => [...current, created]);
    return created;
  }

  async function applyPhotoChange(spoolId: string, photo: PhotoChange): Promise<void> {
    try {
      if (photo.kind === "set") {
        await uploadSpoolPhoto(spoolId, photo.blob);
      } else if (photo.kind === "remove") {
        await removeSpoolPhoto(spoolId);
      }
    } catch (err) {
      // Die Spule ist bereits gespeichert - deshalb kein Fehler im Dialog, sondern ein Hinweis auf der Seite.
      setNotice(t("spools.photoFailed", { reason: err instanceof Error ? err.message : "" }));
    }
  }

  async function handleSubmitSpool(input: CreateSpoolInput, photo: PhotoChange): Promise<void> {
    setNotice(null);
    let spoolId: string;
    if (editingSpool) {
      spoolId = editingSpool.id;
      await apiRequest(`/spools/${spoolId}`, { method: "PATCH", body: JSON.stringify(input) });
    } else {
      const created = await apiRequest<{ id: string }>("/spools", {
        method: "POST",
        body: JSON.stringify(input)
      });
      spoolId = created.id;
    }
    await applyPhotoChange(spoolId, photo);
    setModalOpen(false);
    await load();
  }

  async function handleArchive(spool: SpoolWithRelations, archive: boolean): Promise<void> {
    await apiRequest(`/spools/${spool.id}/${archive ? "archive" : "unarchive"}`, { method: "POST" });
    await load(true);
  }

  async function handleMarkOpened(spool: SpoolWithRelations): Promise<void> {
    try {
      await apiRequest(`/spools/${spool.id}/mark-opened`, { method: "POST" });
      await load(true);
    } catch (err) {
      setActionNotice(err instanceof ApiRequestError ? err.message : t("spools.markOpenedFailed"));
    }
  }

  async function handleDelete(spool: SpoolWithRelations): Promise<void> {
    if (!window.confirm(t("spools.confirmDelete"))) {
      return;
    }
    await apiRequest(`/spools/${spool.id}`, { method: "DELETE" });
    await load();
  }

  const visibleSpools = useMemo(() => {
    const sorted = sortSpools(filterSpools(spools, filter, LOW_STOCK_THRESHOLD_RATIO), sort, i18n.language);
    return activeColumnSort ? sortSpoolsByColumn(sorted, activeColumnSort, i18n.language, materials) : sorted;
  }, [spools, filter, sort, activeColumnSort, materials, i18n.language]);
  // Die zwei Tabs "Angefangene"/"Ungeoeffnete": jede Gruppe behaelt die gewaehlte Sortierung, Seiteneinteilung je Tab.
  const { openedTab, setOpenedTab, startedSpools, unopenedSpools, showTabs, tabSpools, listSpools, listFor, showTabOf } = useSpoolOpenedTabs(visibleSpools, resetPage);
  let emptyText = "";
  if (spools.length === 0) {
    emptyText = t("spools.empty");
  } else if (visibleSpools.length === 0) {
    emptyText = t("spools.filter.noMatch");
  }
  // Seitenweise anzeigen (0 = alle); bei geaenderten Filtern zurueck auf Seite 1
  const pageCount = pageSize === 0 ? 1 : Math.max(1, Math.ceil(listSpools.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pagedSpools = pageSize === 0 ? listSpools : listSpools.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const { focus, jumpTo } = useSpoolJump({ visibleSpools, pageSize, setPage, resetFilter: () => setFilterState(EMPTY_SPOOL_FILTER), listFor, onLocate: showTabOf });
  const SpoolViewComponent = { standard: StandardView, compact: CompactView, list: ListView, swatch: SwatchView }[view];
  const renderSpoolView = (viewSpools: SpoolWithRelations[]): React.JSX.Element => (
    <SpoolViewComponent
      spools={viewSpools}
      materials={materials}
      customFieldDefinitions={customFieldDefinitions}
      isAll={isAll}
      columnSort={activeColumnSort}
      onColumnSort={handleColumnSort}
      allSpools={spools}
      onJumpToSpool={jumpTo}
      focus={focus}
      canEdit={canEdit}
      onEdit={openEdit}
      onArchive={(spool, archive) => void handleArchive(spool, archive)}
      onLabel={setLabelSpool}
      onHistory={setHistorySpool}
      onDrying={setDryingSpool}
      onWeigh={setWeighSpool}
      onMarkOpened={(spool) => void handleMarkOpened(spool)}
      onAddToWishlist={(spool) => void handleAddToWishlist(spool)}
      wishlistedIds={wishlistedIds}
      density={density}
      onDelete={(spool) => void handleDelete(spool)}
    />
  );
  const wishlistedIds = useMemo(
    () => new Set(spools.filter((spool) => isSpoolOnWishlist(spool, wishlistItems)).map((spool) => spool.id)),
    [spools, wishlistItems]
  );
  const archivedCount = spools.filter((spool) => spool.archivedAt).length;
  const locations = knownLocations(spools.map((spool) => spool.location), i18n.language);
  const ownedMaterialIds = new Set(spools.map((spool) => spool.materialId));
  const totalRemainingG = visibleSpools.reduce((sum, spool) => sum + spool.remainingWeightG, 0);
  const formatWeight = (grams: number): string =>
    grams >= 1000 ? `${(grams / 1000).toLocaleString(i18n.language, { maximumFractionDigits: 2 })} kg` : `${grams.toLocaleString(i18n.language)} g`;

  if (loading) {
    return <div>{t("common.loading")}</div>;
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-[var(--color-danger)]">{loadError}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-bold">{t("spools.title")}</h2>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {connection?.connected && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleSync()}
                className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium disabled:opacity-60"
              >
                {syncing ? t("bambu.syncing") : t("bambu.syncFromCloud")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
            >
              {t("bambu.open")}
            </button>
            <button
              type="button"
              onClick={() => setSpoolmanImportOpen(true)}
              className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
            >
              {t("spoolman.open")}
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
            >
              {t("spools.bulk.open")}
            </button>
            <SpoolBulkEdit inventoryId={selectedId ?? ""} spools={spools} manufacturers={manufacturers} onChanged={() => void load(true)} />
            <SpoolCleanup inventoryId={selectedId ?? ""} onChanged={() => void load(true)} />
            <button
              type="button"
              onClick={openCreate}
              className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
              style={{ backgroundColor: "var(--accent)" }}
            >
              {t("spools.addSpool")}
            </button>
          </div>
        )}
      </div>
      {isAll && <p className="text-sm text-[var(--color-text-secondary)]">{t("spools.allHint")}</p>}
      {syncNotice && <p className="text-sm text-[var(--color-text-secondary)]">{syncNotice}</p>}
      {connection && <BambuSyncStatus info={connection} onAssignPending={() => void handleSync()} canAssign={canEdit} busy={syncing} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex w-fit items-center gap-2 text-sm text-[var(--color-text-secondary)]">
          <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
          {t("spools.showArchived")}
        </label>
        <div className="flex items-center gap-3">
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
          {view === "list" && <SpoolDensitySwitch density={density} onChange={setDensity} />}
          <SpoolViewSwitch view={view} onChange={setView} />
        </div>
      </div>
      {exportError && <p className="text-sm text-[var(--color-danger)]">{exportError}</p>}
      {actionNotice && <p className="text-sm text-[var(--color-text-secondary)]">{actionNotice}</p>}

      {notice && <p className="text-sm text-[var(--color-danger)]">{notice}</p>}

      {spools.length > 0 && (
        <>
          <SpoolFilterBar spools={spools} filter={filter} sort={sort} onFilterChange={setFilter} onSortChange={(next) => {
              setSort(next);
              setColumnSort(null);
              setPage(1);
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm text-[var(--color-text-secondary)]">
              {isFilterActive(filter)
                ? t("spools.filter.countSome", { shown: visibleSpools.length, total: spools.length })
                : t("spools.filter.countAll", { count: spools.length })}
              {showArchived && archivedCount > 0 ? ` (${t("spools.filter.archivedPart", { count: archivedCount })})` : ""}
              {" · "}
              {t("spools.filter.remainingTotal", { weight: formatWeight(totalRemainingG) })}
            </p>
            <SpoolPageSizeSelect pageSize={pageSize} onPageSize={setPageSize} />
          </div>
        </>
      )}

      {emptyText ? (
        <p className="text-sm text-[var(--color-text-secondary)]">{emptyText}</p>
      ) : (
        <>
          {showTabs ? (
            <div className="flex flex-col gap-3">
              <SpoolOpenedTabs
                active={openedTab}
                counts={{ started: startedSpools.length, unopened: unopenedSpools.length }}
                summary={t("spools.groups.summary", { count: tabSpools.length, weight: formatWeight(tabSpools.reduce((sum, spool) => sum + spool.remainingWeightG, 0)) })}
                onChange={setOpenedTab}
              />
              <div id={spoolTabPanelId} role="tabpanel" aria-labelledby={`spool-tab-${openedTab}`}>
                {renderSpoolView(pagedSpools)}
              </div>
            </div>
          ) : (
            renderSpoolView(pagedSpools)
          )}
          <SpoolPager page={currentPage} pageCount={pageCount} total={listSpools.length} onPage={setPage} />
        </>
      )}

      {bulkOpen && (
        <BulkSpoolModal
          materials={materials}
          manufacturers={manufacturers}
          inventories={editableInventories}
          defaultInventoryId={selectedId ?? ""}
          defaultManufacturerId={defaultManufacturerId}
          priceSuggestions={priceSuggestions}
          locations={locations}
          ownedMaterialIds={ownedMaterialIds}
          onClose={() => setBulkOpen(false)}
          onCreated={(count) => {
            setBulkOpen(false);
            setActionNotice(t("spools.bulk.created", { count }));
            void load(true);
          }}
        />
      )}

      {modalOpen && (
        <SpoolFormModal
          materials={materials}
          manufacturers={manufacturers}
          customFieldDefinitions={customFieldDefinitions}
          initialSpool={editingSpool}
          onClose={() => setModalOpen(false)}
          onCreateMaterial={handleCreateMaterial}
          onCreateManufacturer={handleCreateManufacturer}
          photoUploadEnabled={photoUploadEnabled}
          inventories={editableInventories}
          defaultInventoryId={selectedId ?? ""}
          defaultManufacturerId={defaultManufacturerId}
          priceSuggestions={priceSuggestions}
          locations={locations}
          onSubmit={handleSubmitSpool}
        />
      )}

      {syncQuestions && (
        <BambuSyncQuestionsModal
          inventoryId={syncQuestions.inventoryId}
          questions={syncQuestions.questions}
          onLater={() => setSyncQuestions(null)}
          onDone={(result) => void showSyncResult(syncQuestions.inventoryId, result)}
        />
      )}

      {importOpen && selectedId && inventory && (
        <BambuImportModal
          inventoryId={selectedId}
          inventoryName={inventory.name}
          isOwner={isOwner}
          onConnectionChanged={() => void loadConnection()}
          onClose={() => setImportOpen(false)}
          onImported={() => void load(true)}
        />
      )}

      {spoolmanImportOpen && selectedId && inventory && (
        <SpoolmanImportModal
          inventoryId={selectedId}
          inventoryName={inventory.name}
          onClose={() => setSpoolmanImportOpen(false)}
          onImported={() => void load(true)}
        />
      )}

      {labelSpool && <SpoolLabelModal spool={labelSpool} onClose={() => setLabelSpool(null)} />}
      {historySpool && <SpoolHistoryModal spool={historySpool} onClose={() => setHistorySpool(null)} />}
      {dryingSpool && (
        <SpoolDryingModal
          spool={dryingSpool}
          onClose={() => setDryingSpool(null)}
          onLogged={() => setActionNotice(t("spools.drying.logged"))}
        />
      )}
      {weighSpool && (
        <SpoolWeighModal
          spool={weighSpool}
          onClose={() => setWeighSpool(null)}
          onWeighed={() => {
            setActionNotice(t("spools.weigh.logged"));
            void load(true);
          }}
        />
      )}
    </div>
  );
}
