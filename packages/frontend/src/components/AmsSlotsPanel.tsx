import type { TFunction } from "i18next";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AMS_SLOTS_PER_UNIT,
  EXTERNAL_AMS_SLOT_INDEX,
  type AmsSlotView,
  type PrinterLiveStatus,
  type SpoolWithRelations
} from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { amsMismatches } from "../lib/amsMismatch.js";
import { visibleAmsUnits } from "../lib/amsUnits.js";
import { mergeLiveSlots } from "../lib/mergeLiveSlots.js";
import { getSocket } from "../lib/socket.js";
import { AmsGraphic } from "./AmsGraphic.js";
import { AmsSlotModal } from "./AmsSlotModal.js";

interface AmsSlotsPanelProps {
  printerId: string;
  inventoryId: string;
  canEdit: boolean;
  // Aktueller Stand vom Drucker; ueberschreibt Material, Farbe und Fuellstand der geladenen Faecher
  liveStatus: PrinterLiveStatus | undefined;
}

function concernsInventory(change: unknown, inventoryId: string): boolean {
  return typeof change === "object" && change !== null && "inventoryId" in change && change.inventoryId === inventoryId;
}

function slotTitle(t: TFunction, slotIndex: number, multipleUnits: boolean): string {
  if (slotIndex === EXTERNAL_AMS_SLOT_INDEX) {
    return t("printers.ams.external");
  }
  const index = (slotIndex % AMS_SLOTS_PER_UNIT) + 1;
  return multipleUnits
    ? t("printers.ams.slotInUnit", { unit: Math.floor(slotIndex / AMS_SLOTS_PER_UNIT) + 1, index })
    : t("printers.ams.slot", { index });
}

// Zuordnung "welche Spule liegt in welchem AMS-Slot (bzw. extern)" - Grundlage der automatischen Verbrauchsbuchung.
export function AmsSlotsPanel({ printerId, inventoryId, canEdit, liveStatus }: AmsSlotsPanelProps): React.JSX.Element | null {
  const { t } = useTranslation();
  const [slots, setSlots] = useState<AmsSlotView[] | null>(null);
  const [spools, setSpools] = useState<SpoolWithRelations[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openSlot, setOpenSlot] = useState<number | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [slotData, spoolData] = await Promise.all([
        apiRequest<AmsSlotView[]>(`/printers/${printerId}/ams-slots`),
        apiRequest<SpoolWithRelations[]>(`/spools?inventoryId=${inventoryId}&archived=exclude`)
      ]);
      setSlots(slotData);
      setSpools(spoolData);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("printers.ams.loadFailed"));
    }
  }, [printerId, inventoryId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  // Zuordnungen aendern sich auch ohne diese Seite (Bambu-Abgleich, andere Benutzer): dann neu laden - ebenso nach einer
  // Wiederverbindung, weil Meldungen waehrend der Unterbrechung verloren sind.
  useEffect(() => {
    const socket = getSocket();
    function reload(): void {
      void load();
    }
    function handleChanged(change: unknown): void {
      if (concernsInventory(change, inventoryId)) {
        reload();
      }
    }
    socket.on("ams:changed", handleChanged);
    socket.on("connect", reload);
    return () => {
      socket.off("ams:changed", handleChanged);
      socket.off("connect", reload);
    };
  }, [load, inventoryId]);

  const closeModal = useCallback(() => {
    setOpenSlot(null);
    setAssignError(null);
  }, []);

  async function assign(slotIndex: number, spoolId: string): Promise<void> {
    setBusy(true);
    setAssignError(null);
    try {
      setSlots(await apiRequest<AmsSlotView[]>(`/printers/${printerId}/ams-slots/${slotIndex}`, {
        method: "PUT",
        body: JSON.stringify({ spoolId: spoolId || null })
      }));
      closeModal();
    } catch (err) {
      setAssignError(err instanceof ApiRequestError ? err.message : t("printers.ams.assignFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (!slots) {
    return error ? <p className="text-xs text-[var(--color-danger)]">{error}</p> : null;
  }

  // Immer alle vier Faecher der ersten AMS plus die externe Spule anzeigen, auch ohne Live-Meldung vom Drucker; weitere
  // AMS-Einheiten erscheinen, sobald der Drucker sie meldet.
  const views = mergeLiveSlots(slots, liveStatus);
  const units = visibleAmsUnits(views.map((slot) => slot.slotIndex));
  const selected =
    openSlot === null
      ? null
      : (views.find((slot) => slot.slotIndex === openSlot) ?? {
          slotIndex: openSlot,
          reportedMaterial: null,
          reportedColorHex: null,
          remainingPercent: null,
          spoolId: null,
          spoolLabel: null
        });

  return (
    <div className="mt-2 flex flex-col gap-1.5 border-t border-[var(--color-border)] pt-2">
      <div className="text-xs font-semibold text-[var(--color-text-secondary)]">{t("printers.ams.title")}</div>
      {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}
      <AmsGraphic
        slots={views}
        units={units}
        activeSlotIndex={liveStatus?.connected ? (liveStatus.activeSlotIndex ?? null) : null}
        humidity={liveStatus?.connected ? (liveStatus.amsHumidity ?? []) : []}
        change={liveStatus?.connected ? liveStatus.filamentChange : null}
        selectedSlotIndex={openSlot}
        mismatches={amsMismatches(views, spools)}
        onSelect={canEdit ? setOpenSlot : undefined}
      />
      {selected && (
        <AmsSlotModal
          title={slotTitle(t, selected.slotIndex, units.length > 1)}
          slot={selected}
          spools={spools}
          busy={busy}
          error={assignError}
          onAssign={(spoolId) => void assign(selected.slotIndex, spoolId)}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
