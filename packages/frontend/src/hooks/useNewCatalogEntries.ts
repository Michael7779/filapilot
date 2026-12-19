import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CreateManufacturerInput, CreateMaterialInput, Manufacturer, Material } from "@filapilot/shared";

interface NewCatalogInput {
  setError: (message: string) => void;
  onCreateManufacturer: (input: CreateManufacturerInput) => Promise<Manufacturer>;
  onCreateMaterial: (input: CreateMaterialInput) => Promise<Material>;
}

// Neuen Hersteller oder neues Material direkt aus dem Spulen-Formular anlegen (beim Speichern).
export function useNewCatalogEntries({ setError, onCreateManufacturer, onCreateMaterial }: NewCatalogInput) {
  const { t } = useTranslation();
  const [showNewMaterial, setShowNewMaterial] = useState(false);
  const [newMaterial, setNewMaterial] = useState({
    name: "",
    printTempMinC: "",
    printTempMaxC: "",
    bedTempC: ""
  });
  const [showNewManufacturer, setShowNewManufacturer] = useState(false);
  const [newManufacturerName, setNewManufacturerName] = useState("");

  // null = Validierung fehlgeschlagen, Fehlermeldung ist bereits gesetzt.
  async function resolveManufacturerId(selectedManufacturerId: string): Promise<string | null> {
    if (!showNewManufacturer) {
      return selectedManufacturerId;
    }
    if (!newManufacturerName.trim()) {
      setError(t("spools.newManufacturerName"));
      return null;
    }
    const created = await onCreateManufacturer({ name: newManufacturerName.trim() });
    return created.id;
  }

  async function resolveMaterialId(manufacturerId: string, selectedMaterialId: string): Promise<string | null> {
    if (!showNewMaterial) {
      return selectedMaterialId;
    }
    if (!newMaterial.name.trim()) {
      setError(t("spools.newMaterialName"));
      return null;
    }
    const created = await onCreateMaterial({
      name: newMaterial.name.trim(),
      manufacturerId,
      printTempMinC: Number(newMaterial.printTempMinC) || 0,
      printTempMaxC: Number(newMaterial.printTempMaxC) || 0,
      bedTempC: newMaterial.bedTempC.trim() ? Number(newMaterial.bedTempC) : null,
      bedTempMaxC: null,
      // Dichte/Durchmesser gibt es hier nicht direkt ein - laesst sich unter Einstellungen -> Stammdaten nachtragen.
      densityGCm3: null,
      filamentDiameterMm: 1.75,
      priceRefillCents: null,
      priceWithSpoolCents: null
    });
    return created.id;
  }

  return {
    showNewMaterial,
    setShowNewMaterial,
    newMaterial,
    setNewMaterial,
    showNewManufacturer,
    setShowNewManufacturer,
    newManufacturerName,
    setNewManufacturerName,
    resolveManufacturerId,
    resolveMaterialId
  };
}
