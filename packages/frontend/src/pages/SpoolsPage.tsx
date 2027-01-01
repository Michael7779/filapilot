import { useCallback, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  EMPTY_SPOOL_FILTER,
  LOW_STOCK_THRESHOLD_RATIO,
  filterSpools,
  isSpoolOnWishlist,
  isFilterActive,
  sortSpools,
  sortSpoolsByColumn,
  type SpoolColumnSort,
  type SpoolFilter,
  type SpoolSortColumn,
  type SpoolSortKey
} from "@filapilot/shared";
import type { CreateSpoolInput, SpoolWithRelations } from "@filapilot/shared";
import { apiRequest } from "../lib/api.js";
import { SpoolFilterBar } from "../components/SpoolFilterBar.js";
import { SpoolOpenedTabs, spoolTabPanelId } from "../components/SpoolOpenedTabs.js";
import { useSpoolOpenedTabs } from "../hooks/useSpoolOpenedTabs.js";
import { BambuSyncStatus } from "../components/BambuSyncStatus.js";
import { knownLocations } from "../lib/spoolFields.js";
import { ListView } from "../components/SpoolListView.js";
import { CompactView, StandardView, SwatchView } from "../components/SpoolViews.js";
import { SpoolPager, SpoolPageSizeSelect } from "../components/SpoolViewControls.js";
import { useSpoolPreferences } from "../hooks/useSpoolPreferences.js";
import { useSpoolDensity } from "../hooks/useSpoolDensity.js";
import { useSpoolJump } from "../hooks/useSpoolJump.js";
import { useWishlistItems } from "../hooks/useWishlistItems.js";
import { useCurrentInventory } from "../hooks/useCurrentInventory.js";
import { useInventoryStore } from "../stores/useInventoryStore.js";
import { type PhotoChange } from "../lib/spoolPhoto.js";

import { useSpoolPageData } from "../hooks/useSpoolPageData.js";
import { useSpoolSync } from "../hooks/useSpoolSync.js";
import { useSpoolActions } from "../hooks/useSpoolActions.js";
import { useImportDialogs } from "../hooks/useImportDialogs.js";
import { SpoolPageHeader } from "../components/spools/SpoolPageHeader.js";
import { SpoolViewToolbar } from "../components/spools/SpoolViewToolbar.js";
import { SpoolPageDialogs } from "../components/spools/SpoolPageDialogs.js";
import { useSpoolMove } from "../hooks/useSpoolMove.js";
import { useSpoolSelection } from "../hooks/useSpoolSelection.js";
import { SpoolSelectionPanel } from "../components/spools/SpoolSelectionPanel.js";
import { InventorySheetModal } from "../components/spools/InventorySheetModal.js";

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
  const [editingSpool, setEditingSpool] = useState<SpoolWithRelations | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [labelSpool, setLabelSpool] = useState<SpoolWithRelations | null>(null);
  const [historySpool, setHistorySpool] = useState<SpoolWithRelations | null>(null);
  const [dryingSpool, setDryingSpool] = useState<SpoolWithRelations | null>(null);
  const [weighSpool, setWeighSpool] = useState<SpoolWithRelations | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { selectedId, isAll, canEdit, isOwner, inventory } = useCurrentInventory();
  const inventories = useInventoryStore((state) => state.inventories);
  const editableInventories = inventories.filter((inventory) => inventory.role === "OWNER" || inventory.role === "EDITOR");
  const data = useSpoolPageData(selectedId, showArchived);
  const { spools, materials, manufacturers, customFieldDefinitions, loading, loadError, connection, load } = data;
  const { importOpen, setImportOpen, spoolmanImportOpen, setSpoolmanImportOpen, openSpoolmanImport, manageConnection } = useImportDialogs(canEdit, isOwner, connection);
  const sync = useSpoolSync(selectedId, data, canEdit);
  const { syncing, syncNotice, handleSync } = sync;
  const actions = useSpoolActions({ selectedId, showArchived, load, reloadWishlist });
  const { notice, setNotice, exporting, exportError, actionNotice, setActionNotice, handleExport, handleArchive } = actions;
  const { handleAddToWishlist, applyPhotoChange, handleMarkOpened, handleDelete } = actions;

  const showDone = (message: string): void => {
    setActionNotice(message);
    void load(true);
  };
  const move = useSpoolMove(showDone);
  // Mehrere markieren: nur in der Listen-Ansicht eines Lagers, in dem man bearbeiten darf
  const marking = useSpoolSelection(selectedId, view === "list" && canEdit && !isAll);

  function openCreate(): void {
    setEditingSpool(null);
    setModalOpen(true);
  }

  function openEdit(spool: SpoolWithRelations): void {
    setEditingSpool(spool);
    setModalOpen(true);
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
      onMove={move.open}
      onAddToWishlist={(spool) => void handleAddToWishlist(spool)}
      wishlistedIds={wishlistedIds}
      density={density}
      selection={marking.selection}
      onDelete={(spool) => void handleDelete(spool)}
    />
  );
  const wishlistedIds = useMemo(
    () => new Set(spools.filter((spool) => isSpoolOnWishlist(spool, wishlistItems)).map((spool) => spool.id)),
    [spools, wishlistItems]
  );
  const archivedCount = spools.filter((spool) => spool.archivedAt).length;
  const locations = knownLocations(spools.map((spool) => spool.location), i18n.language);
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
      <SpoolPageHeader
        canEdit={canEdit}
        connection={connection}
        syncing={syncing}
        selectedId={selectedId}
        isAll={isAll}
        spools={spools}
        manufacturers={manufacturers}
        handleSync={handleSync}
        setImportOpen={setImportOpen}
        setBulkOpen={setBulkOpen}
        load={load}
        openCreate={openCreate}
        onPrintSheet={() => setSheetOpen(true)}
      />
      {isAll &&<p className="text-sm text-[var(--color-text-secondary)]">{t("spools.allHint")}</p>}
      {syncNotice && <p className="text-sm text-[var(--color-text-secondary)]">{syncNotice}</p>}
      {connection && (
        <BambuSyncStatus
          info={connection}
          onAssignPending={() => void handleSync()}
          canAssign={canEdit}
          busy={syncing}
          onManage={manageConnection}
        />
      )}
      <SpoolViewToolbar
        showArchived={showArchived}
        setShowArchived={setShowArchived}
        selectedId={selectedId}
        exporting={exporting}
        handleExport={handleExport}
        view={view}
        setView={setView}
        density={density}
        setDensity={setDensity}
        onSpoolmanImport={openSpoolmanImport}
      />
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

      {marking.selection && selectedId && (
        <SpoolSelectionPanel
          inventoryId={selectedId}
          spools={spools}
          filtered={visibleSpools}
          shown={pagedSpools}
          selected={marking.selected}
          setSelected={marking.setSelected}
          manufacturers={manufacturers}
          locations={locations}
          wishlistedIds={wishlistedIds}
          onDone={showDone}
          reloadWishlist={reloadWishlist}
        />
      )}

      <SpoolPageDialogs
        data={data}
        sync={sync}
        selectedId={selectedId}
        inventory={inventory}
        isOwner={isOwner}
        editableInventories={editableInventories}
        locations={locations}
        bulkOpen={bulkOpen}
        setBulkOpen={setBulkOpen}
        modalOpen={modalOpen}
        setModalOpen={setModalOpen}
        editingSpool={editingSpool}
        handleSubmitSpool={handleSubmitSpool}
        importOpen={importOpen}
        setImportOpen={setImportOpen}
        spoolmanImportOpen={spoolmanImportOpen}
        setSpoolmanImportOpen={setSpoolmanImportOpen}
        labelSpool={labelSpool}
        setLabelSpool={setLabelSpool}
        historySpool={historySpool}
        setHistorySpool={setHistorySpool}
        dryingSpool={dryingSpool}
        setDryingSpool={setDryingSpool}
        weighSpool={weighSpool}
        setWeighSpool={setWeighSpool}
        setActionNotice={setActionNotice}
      />
      {move.dialog}
      {sheetOpen && (
        <InventorySheetModal
          spools={visibleSpools}
          allSpools={spools}
          isAll={isAll}
          title={inventory?.name ?? t("spools.sheet.allInventories")}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}
