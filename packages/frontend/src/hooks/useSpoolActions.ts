import { useState } from "react";
import { useTranslation } from "react-i18next";
import { catalogColorFor, type SpoolWithRelations, type WishlistDelivery } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { downloadFile } from "../lib/download.js";
import { removeSpoolPhoto, uploadSpoolPhoto, type PhotoChange } from "../lib/spoolPhoto.js";

// Die Lieferform kennt man nur bei einer ungeoeffneten Spule; bei einer angebrochenen bleibt sie offen (egal).
function wishlistDeliveryOf(spool: SpoolWithRelations): WishlistDelivery {
  if (spool.openedAt !== null) {
    return "ANY";
  }
  return spool.isRefill ? "REFILL" : "SPOOL";
}

interface SpoolActionsInput {
  selectedId: string | null;
  showArchived: boolean;
  load: (silent?: boolean) => Promise<void>;
  reloadWishlist: () => Promise<unknown>;
}

// Aktionen der Spulenseite (Export, Wunschliste, Archivieren, Loeschen, Foto) samt ihren Hinweisen.
export function useSpoolActions({ selectedId, showArchived, load, reloadWishlist }: SpoolActionsInput) {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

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

  return {
    notice,
    setNotice,
    exporting,
    exportError,
    actionNotice,
    setActionNotice,
    handleExport,
    handleAddToWishlist,
    applyPhotoChange,
    handleArchive,
    handleMarkOpened,
    handleDelete
  };
}
