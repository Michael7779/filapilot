import { useTranslation } from "react-i18next";
import type { Manufacturer, Material } from "@filapilot/shared";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import type { useNewCatalogEntries } from "../../hooks/useNewCatalogEntries.js";
import { useInventoryStore } from "../../stores/useInventoryStore.js";
import { LABEL_CLASS, SELECT_CLASS, SMALL_INPUT_CLASS } from "./formClasses.js";

interface CatalogFieldsProps {
  entries: ReturnType<typeof useNewCatalogEntries>;
  manufacturerId: string;
  materialId: string;
  chosenManufacturerId: string;
  manufacturers: Manufacturer[];
  availableMaterials: Material[];
  selectedMaterial: Material | undefined;
  selectedBedTemp: string | null;
  handleManufacturerChange: (manufacturerId: string) => void;
  handleMaterialChange: (materialId: string) => void;
}

// Hersteller und Material waehlen - oder gleich neu anlegen.
export function CatalogFields(props: CatalogFieldsProps): React.JSX.Element {
  const { entries, manufacturerId, materialId, chosenManufacturerId, manufacturers, availableMaterials } = props;
  const { selectedMaterial, selectedBedTemp, handleManufacturerChange, handleMaterialChange } = props;
  const { showNewMaterial, setShowNewMaterial, newMaterial, setNewMaterial } = entries;
  const { showNewManufacturer, setShowNewManufacturer, newManufacturerName, setNewManufacturerName } = entries;
  const { t, i18n } = useTranslation();
  // Stammdaten einer verbundenen Installation pflegt deren Besitzer
  const canCreate = useInventoryStore((state) => state.remote === null);
  return (
    <>
        <label className={LABEL_CLASS}>
          {t("spools.manufacturer")}
          <select
            value={manufacturerId}
            onChange={(event) => handleManufacturerChange(event.target.value)}
            disabled={showNewManufacturer}
            className={SELECT_CLASS}
          >
            <option value="">{t("spools.selectManufacturer")}</option>
            {sortAlphabetically(manufacturers, (m) => m.name, i18n.language).map((manufacturer) => (
              <option key={manufacturer.id} value={manufacturer.id}>
                {manufacturer.name}
              </option>
            ))}
          </select>
        </label>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowNewManufacturer((value) => !value)}
            className="self-start text-xs font-medium text-[var(--accent)]"
          >
            {t("spools.newManufacturerToggle")}
          </button>
        )}

        {showNewManufacturer && (
          <input
            type="text"
            placeholder={t("spools.newManufacturerName")}
            value={newManufacturerName}
            onChange={(event) => setNewManufacturerName(event.target.value)}
            className={SMALL_INPUT_CLASS}
          />
        )}

        <label className={LABEL_CLASS}>
          {t("spools.material")}
          <select
            value={materialId}
            onChange={(event) => handleMaterialChange(event.target.value)}
            disabled={showNewMaterial || (!chosenManufacturerId && !showNewManufacturer)}
            className={SELECT_CLASS}
          >
            <option value="">
              {chosenManufacturerId || showNewManufacturer
                ? t("spools.selectMaterial")
                : t("spools.selectManufacturerFirst")}
            </option>
            {sortAlphabetically(availableMaterials, (m) => m.name, i18n.language).map((material) => (
              <option key={material.id} value={material.id}>
                {material.name}
              </option>
            ))}
          </select>
        </label>

        {selectedMaterial && !showNewMaterial && (
          <p className="-mt-1 text-xs text-[var(--color-text-muted)]">
            {t("spools.tempHint", {
              min: selectedMaterial.printTempMinC,
              max: selectedMaterial.printTempMaxC
            })}
            {selectedBedTemp && ` · ${selectedBedTemp}`}
          </p>
        )}

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowNewMaterial((value) => !value)}
            className="self-start text-xs font-medium text-[var(--accent)]"
          >
            {t("spools.newMaterialToggle")}
          </button>
        )}

        {showNewMaterial && (
          <div className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3">
            <input
              type="text"
              placeholder={t("spools.newMaterialName")}
              value={newMaterial.name}
              onChange={(event) => setNewMaterial({ ...newMaterial, name: event.target.value })}
              className={SMALL_INPUT_CLASS}
            />
            <div className="flex gap-2">
              <input
                type="number"
                placeholder={t("spools.newMaterialMinTemp")}
                value={newMaterial.printTempMinC}
                onChange={(event) =>
                  setNewMaterial({ ...newMaterial, printTempMinC: event.target.value })
                }
                className={`w-1/3 ${SMALL_INPUT_CLASS}`}
              />
              <input
                type="number"
                placeholder={t("spools.newMaterialMaxTemp")}
                value={newMaterial.printTempMaxC}
                onChange={(event) =>
                  setNewMaterial({ ...newMaterial, printTempMaxC: event.target.value })
                }
                className={`w-1/3 ${SMALL_INPUT_CLASS}`}
              />
              <input
                type="number"
                placeholder={t("spools.newMaterialBedTemp")}
                value={newMaterial.bedTempC}
                onChange={(event) => setNewMaterial({ ...newMaterial, bedTempC: event.target.value })}
                className={`w-1/3 ${SMALL_INPUT_CLASS}`}
              />
            </div>
          </div>
        )}
    </>
  );
}
