import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";
import { availableMaterialsFor, colorAfterCatalogChange, suggestPrice } from "@filapilot/shared";
import { formatBedTemp } from "../lib/formatTemps.js";
import type { PhotoChange } from "../lib/spoolPhoto.js";
import { SpoolPhotoField } from "./SpoolPhotoField.js";
import { SpoolColorFields } from "./SpoolColorFields.js";
import { SpoolCustomFieldsFields } from "./SpoolCustomFieldsFields.js";
import { SpoolPackagingField } from "./SpoolPackagingField.js";
import { SpoolStorageFields } from "./SpoolStorageFields.js";
import { tareEnabledFor } from "../lib/tareWeight.js";
import { useNewCatalogEntries } from "../hooks/useNewCatalogEntries.js";
import { CatalogFields } from "./spoolForm/CatalogFields.js";
import { toFormState, toSpoolInput } from "./spoolForm/spoolFormState.js";
import { LABEL_CLASS, SELECT_CLASS } from "./spoolForm/formClasses.js";
import type { CustomFieldValues } from "@filapilot/shared";
import { type SpoolFormModalProps } from "./spoolForm/types.js";

export function SpoolFormModal({
  materials,
  manufacturers,
  customFieldDefinitions,
  initialSpool,
  onClose,
  onCreateMaterial,
  onCreateManufacturer,
  photoUploadEnabled,
  inventories,
  defaultInventoryId,
  defaultManufacturerId,
  priceSuggestions,
  locations,
  onSubmit
}: SpoolFormModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState(toFormState(initialSpool, defaultManufacturerId));
  const [customFields, setCustomFields] = useState<CustomFieldValues>(initialSpool?.customFields ?? {});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [photo, setPhoto] = useState<PhotoChange>({ kind: "none" });
  const [inventoryId, setInventoryId] = useState(initialSpool?.inventoryId ?? defaultInventoryId);
  // Nur beim Neuanlegen relevant - eine neue Spule ist standardmaessig ungeoeffnet (siehe schema.prisma Spool.openedAt).
  const [alreadyOpened, setAlreadyOpened] = useState(false);
  const [isRefill, setIsRefill] = useState(initialSpool?.isRefill ?? false);
  // Sobald der Preis von Hand angefasst wurde (oder bei einer bestehenden Spule), wird er nicht mehr vorbelegt.
  const [priceTouched, setPriceTouched] = useState(initialSpool !== null);
  const entries = useNewCatalogEntries({ setError, onCreateManufacturer, onCreateMaterial });
  const { showNewMaterial, showNewManufacturer, resolveManufacturerId, resolveMaterialId } = entries;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Materialien gelten fuer einen Hersteller oder allgemein (manufacturerId === null).
  const chosenManufacturerId = showNewManufacturer ? "" : form.manufacturerId;
  const availableMaterials = availableMaterialsFor(materials, chosenManufacturerId || null);
  const selectedMaterial = materials.find((material) => material.id === form.materialId);
  const selectedManufacturer = manufacturers.find((manufacturer) => manufacturer.id === form.manufacturerId);
  const defaultTare = showNewManufacturer ? null : selectedManufacturer?.defaultTareWeightG;
  const tareValue = form.tareWeightG ?? String(defaultTare ?? "");
  const showTare = tareEnabledFor(inventories, inventoryId);
  const locationValue = form.location ?? inventories.find((entry) => entry.id === inventoryId)?.defaultLocation ?? "";
  // Lieferform (Nachfuellung / mit Spule) gibt es nur bei noch nicht angebrochenen Spulen.
  const isUnopened = initialSpool ? initialSpool.openedAt === null : !alreadyOpened;
  const suggestedPrice = suggestPrice(priceSuggestions, selectedMaterial, chosenManufacturerId, isUnopened && isRefill);
  const selectedBedTemp = selectedMaterial ? formatBedTemp(selectedMaterial.bedTempC, selectedMaterial.bedTempMaxC, t) : null;

  // Bei einer neuen Spule den Preis vorbelegen, solange er nicht von Hand geaendert wurde; bei Wechsel von Material oder
  // Lieferform wird er neu vorgeschlagen (ohne Vorschlag leer).
  const suggestedCents = suggestedPrice?.priceCents ?? null;
  useEffect(() => {
    if (!priceTouched) {
      setForm((current) => ({ ...current, purchasePriceEuro: suggestedCents === null ? "" : String(suggestedCents / 100) }));
    }
  }, [priceTouched, suggestedCents]);

  // Eine aus der Voreinstellung gewaehlte Farbe bleibt nicht stehen, wenn das neue Hersteller/Material-Paar sie nicht
  // anbietet (sonst steht z.B. "Grau" bei PLA Matte); von Hand getippte Farben bleiben.
  function colorFieldsAfterChange(nextManufacturerId: string, nextMaterialId: string): { colorName: string; colorHex: string; colorHex2: string } {
    const current = { colorName: form.colorName, colorHex: form.colorHex, colorHex2: form.colorHex2 };
    const kept = colorAfterCatalogChange(
      { name: form.colorName, hex: form.colorHex },
      { manufacturerName: selectedManufacturer?.name ?? null, materialName: selectedMaterial?.name ?? null },
      {
        manufacturerName: manufacturers.find((manufacturer) => manufacturer.id === nextManufacturerId)?.name ?? null,
        materialName: materials.find((material) => material.id === nextMaterialId)?.name ?? null
      }
    );
    return kept ? current : { colorName: "", colorHex: "", colorHex2: "" };
  }

  function handleManufacturerChange(manufacturerId: string): void {
    const stillFits = availableMaterialsFor(materials, manufacturerId || null).some(
      (material) => material.id === form.materialId
    );
    const nextMaterialId = stillFits ? form.materialId : "";
    setForm({ ...form, manufacturerId, materialId: nextMaterialId, ...colorFieldsAfterChange(manufacturerId, nextMaterialId) });
  }

  function handleMaterialChange(materialId: string): void {
    setForm({ ...form, materialId, ...colorFieldsAfterChange(form.manufacturerId, materialId) });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const manufacturerId = await resolveManufacturerId(form.manufacturerId);
      const materialId = manufacturerId ? await resolveMaterialId(manufacturerId, form.materialId) : null;

      if (!materialId || !manufacturerId || !form.colorName.trim()) {
        setError((prev) => prev ?? "Bitte alle Pflichtfelder ausfüllen.");
        setSubmitting(false);
        return;
      }

      await onSubmit(
        toSpoolInput({
          form,
          materialId,
          manufacturerId,
          inventoryId,
          showTare,
          tareValue,
          locationValue,
          isUnopened,
          isRefill,
          initialSpool,
          customFields,
          alreadyOpened
        }),
        photo
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="flex max-h-[90dvh] w-full max-w-[420px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 className="text-lg font-bold">
          {initialSpool ? t("spools.editSpool") : t("spools.addSpool")}
        </h2>

        {inventories.length > 1 && (
          <label className={LABEL_CLASS}>
            {t("spools.inventory")}
            <select value={inventoryId} onChange={(event) => setInventoryId(event.target.value)} className={SELECT_CLASS}>
              {sortAlphabetically(inventories, (entry) => entry.name, i18n.language).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <CatalogFields
          entries={entries}
          manufacturerId={form.manufacturerId}
          materialId={form.materialId}
          chosenManufacturerId={chosenManufacturerId}
          manufacturers={manufacturers}
          availableMaterials={availableMaterials}
          selectedMaterial={selectedMaterial}
          selectedBedTemp={selectedBedTemp}
          handleManufacturerChange={handleManufacturerChange}
          handleMaterialChange={handleMaterialChange}
        />

        <SpoolColorFields
          value={{ colorName: form.colorName, colorHex: form.colorHex, colorHex2: form.colorHex2 }}
          onChange={(value) => setForm({ ...form, ...value })}
          manufacturerName={showNewManufacturer ? null : (selectedManufacturer?.name ?? null)}
          materialName={showNewMaterial ? null : (selectedMaterial?.name ?? null)}
        />

        <div className="flex min-w-0 gap-2">
          <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
            {t("spools.initialWeight")}
            <input
              type="number"
              min={1}
              value={form.initialWeightG}
              onChange={(event) => setForm({ ...form, initialWeightG: event.target.value })}
              className={`w-full ${SELECT_CLASS}`}
            />
          </label>
          <label className={`min-w-0 flex-1 ${LABEL_CLASS}`}>
            {t("spools.remainingWeight")}
            <input
              type="number"
              min={0}
              value={form.remainingWeightG}
              onChange={(event) => setForm({ ...form, remainingWeightG: event.target.value })}
              className={`w-full ${SELECT_CLASS}`}
            />
          </label>
        </div>

        <SpoolStorageFields
          values={{ tareWeightG: tareValue, location: locationValue, purchasedAt: form.purchasedAt }}
          locations={locations}
          showTare={showTare}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        />

        {isUnopened && <SpoolPackagingField isRefill={isRefill} onChange={setIsRefill} />}

        <label className={LABEL_CLASS}>
          {t("spools.purchasePrice")}
          <input
            type="number"
            step="0.01"
            min={0}
            value={form.purchasePriceEuro}
            onChange={(event) => {
              setPriceTouched(true);
              setForm({ ...form, purchasePriceEuro: event.target.value });
            }}
            className={SELECT_CLASS}
          />
          {!priceTouched && suggestedPrice && (
            <span className="text-xs font-normal text-[var(--color-text-muted)]">{t(`spools.priceHint.${suggestedPrice.source}`)}</span>
          )}
        </label>

        <label className={LABEL_CLASS}>
          {t("spools.note")}
          <textarea
            value={form.note}
            onChange={(event) => setForm({ ...form, note: event.target.value })}
            rows={2}
            maxLength={500}
            className={SELECT_CLASS}
          />
        </label>

        {!initialSpool && (
          <label className="flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
            <input type="checkbox" checked={alreadyOpened} onChange={(event) => setAlreadyOpened(event.target.checked)} />
            {t("spools.alreadyOpened")}
          </label>
        )}

        <SpoolCustomFieldsFields definitions={customFieldDefinitions} values={customFields} onChange={setCustomFields} />

        {photoUploadEnabled && (
          <SpoolPhotoField currentUrl={initialSpool?.photoUrl ?? null} value={photo} onChange={setPhoto} />
        )}

        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}

        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
