import type { CreateSpoolInput, CustomFieldValues, SpoolWithRelations } from "@filapilot/shared";
import { purchaseDateToSave, toDateInput } from "../../lib/spoolFields.js";
import { tareToSave } from "../../lib/tareWeight.js";

export function toFormState(spool: SpoolWithRelations | null, defaultManufacturerId: string | null) {
  return {
    materialId: spool?.materialId ?? "",
    manufacturerId: spool?.manufacturerId ?? defaultManufacturerId ?? "",
    colorName: spool?.colorName ?? "",
    colorHex: spool?.colorHex ?? "",
    colorHex2: spool?.colorHex2 ?? "",
    initialWeightG: spool ? String(spool.initialWeightG) : "1000",
    remainingWeightG: spool ? String(spool.remainingWeightG) : "1000",
    // null = noch nicht angefasst: eine neue Spule zeigt dann den Standardwert von Hersteller bzw. Lager
    tareWeightG: spool ? String(spool.tareWeightG ?? "") : (null as string | null),
    location: spool ? (spool.location ?? "") : (null as string | null),
    purchasedAt: toDateInput(spool?.purchasedAt),
    note: spool?.note ?? "",
    purchasePriceEuro: spool?.purchasePriceCents != null ? String(spool.purchasePriceCents / 100) : ""
  };
}

interface SpoolInputSource {
  form: ReturnType<typeof toFormState>;
  materialId: string;
  manufacturerId: string;
  inventoryId: string;
  showTare: boolean;
  tareValue: string;
  locationValue: string;
  isUnopened: boolean;
  isRefill: boolean;
  initialSpool: SpoolWithRelations | null;
  customFields: CustomFieldValues;
  alreadyOpened: boolean;
}

// Aus den Feldern des Formulars die Eingabe fuer den Server bauen.
export function toSpoolInput(source: SpoolInputSource): CreateSpoolInput {
  const { form, materialId, manufacturerId, inventoryId, showTare, tareValue, locationValue } = source;
  const { isUnopened, isRefill, initialSpool, customFields, alreadyOpened } = source;
  return {
      materialId,
      manufacturerId,
      inventoryId,
      colorName: form.colorName.trim(),
      colorHex: form.colorHex.trim() ? form.colorHex.trim() : null,
      colorHex2: form.colorHex2.trim() ? form.colorHex2.trim() : null,
      initialWeightG: Number(form.initialWeightG),
      remainingWeightG: Number(form.remainingWeightG),
      tareWeightG: tareToSave(showTare, tareValue, initialSpool?.tareWeightG),
      purchasePriceCents: form.purchasePriceEuro.trim()
        ? Math.round(Number(form.purchasePriceEuro) * 100)
        : null,
      purchasedAt: purchaseDateToSave(form.purchasedAt, initialSpool?.purchasedAt),
      location: locationValue.trim() || null,
      note: form.note.trim() ? form.note.trim() : null,
      isRefill: isUnopened ? isRefill : (initialSpool?.isRefill ?? false),
      customFields,
      alreadyOpened
  };
}
