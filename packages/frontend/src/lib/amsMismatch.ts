import { differsFromReportedMaterial, type AmsSlotView, type SpoolWithRelations } from "@filapilot/shared";

export interface AmsMismatch {
  slotIndex: number;
  reported: string;
  spoolLabel: string;
}

// Faecher, deren zugeordnete Spule eine andere Materialart hat als der Drucker dort meldet - meist eine veraltete Zuordnung.
export function amsMismatches(slots: readonly AmsSlotView[], spools: readonly SpoolWithRelations[]): AmsMismatch[] {
  const materialOf = new Map(spools.map((spool) => [spool.id, spool.materialName]));
  return slots.flatMap(({ slotIndex, spoolId, spoolLabel, reportedMaterial }) => {
    const material = spoolId === null ? undefined : materialOf.get(spoolId);
    if (!material || !spoolLabel || !reportedMaterial || !differsFromReportedMaterial(material, reportedMaterial)) {
      return [];
    }
    return [{ slotIndex, reported: reportedMaterial, spoolLabel }];
  });
}
