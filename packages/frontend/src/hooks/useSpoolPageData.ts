import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type {
  BambuConnectionInfo,
  CreateManufacturerInput,
  CreateMaterialInput,
  CustomFieldDefinition,
  Manufacturer,
  Material,
  SpoolPriceSuggestion,
  SpoolWithRelations
} from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { fetchSpoolFormDefaults } from "../lib/spoolPhoto.js";

// Alles, was die Spulenseite vom Server laedt (samt Bambu-Verbindung des Lagers), und das Anlegen neuer Katalog-Eintraege.
export function useSpoolPageData(selectedId: string | null, showArchived: boolean) {
  const { t } = useTranslation();
  const [spools, setSpools] = useState<SpoolWithRelations[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [manufacturers, setManufacturers] = useState<Manufacturer[]>([]);
  const [customFieldDefinitions, setCustomFieldDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connection, setConnection] = useState<BambuConnectionInfo | null>(null);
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

  return {
    spools,
    materials,
    manufacturers,
    customFieldDefinitions,
    loading,
    loadError,
    connection,
    photoUploadEnabled,
    defaultManufacturerId,
    priceSuggestions,
    load,
    loadConnection,
    handleCreateMaterial,
    handleCreateManufacturer
  };
}
