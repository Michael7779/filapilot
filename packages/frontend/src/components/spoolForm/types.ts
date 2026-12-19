import type { PhotoChange } from "../../lib/spoolPhoto.js";
import type {
  CreateManufacturerInput,
  CreateMaterialInput,
  CreateSpoolInput,
  CustomFieldDefinition,
  Inventory,
  Manufacturer,
  Material,
  SpoolPriceSuggestion,
  SpoolWithRelations
} from "@filapilot/shared";

export interface SpoolFormModalProps {
  materials: Material[];
  manufacturers: Manufacturer[];
  customFieldDefinitions: CustomFieldDefinition[];
  initialSpool: SpoolWithRelations | null;
  onClose: () => void;
  onCreateMaterial: (input: CreateMaterialInput) => Promise<Material>;
  onCreateManufacturer: (input: CreateManufacturerInput) => Promise<Manufacturer>;
  photoUploadEnabled: boolean;
  // Lager, in denen der Benutzer Spulen anlegen/aendern darf, und das vorbelegte Lager
  inventories: Inventory[];
  defaultInventoryId: string;
  // Vom Admin in den Einstellungen hinterlegter Standard-Hersteller; nur bei einer neuen Spule vorbelegt,
  // eine bestehende Spule behaelt immer ihren eigenen Hersteller.
  defaultManufacturerId: string | null;
  // Zuletzt eingetragene Preise je Hersteller + Material + Lieferform - Vorbelegung des Preises bei einer neuen Spule.
  priceSuggestions: SpoolPriceSuggestion[];
  // Schon benutzte Lagerorte zum Auswaehlen
  locations: string[];
  onSubmit: (input: CreateSpoolInput, photo: PhotoChange) => Promise<void>;
}
