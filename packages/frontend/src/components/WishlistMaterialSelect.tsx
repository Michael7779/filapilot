import { useTranslation } from "react-i18next";
import { availableMaterialsFor, type Material } from "@filapilot/shared";
import { sortAlphabetically } from "../lib/sortAlphabetically.js";

interface WishlistMaterialSelectProps {
  materials: readonly Material[];
  manufacturerId: string;
  value: string;
  onChange: (materialId: string) => void;
  className: string;
}

// Nach einem Wechsel des Herstellers bleibt das Material nur stehen, wenn dieser Hersteller es anbietet (wie im Spulen-Formular).
export function materialAfterManufacturerChange(materials: readonly Material[], nextManufacturerId: string, materialId: string): string {
  return availableMaterialsFor([...materials], nextManufacturerId || null).some((material) => material.id === materialId) ? materialId : "";
}

// Materialauswahl des Wunsch-Dialogs: dieselbe Liste wie beim Hinzufuegen einer Spule (hat der Hersteller eigene Materialien, nur diese).
// Ein schon gespeichertes Material, das dazu nicht passt (z.B. ein allgemeines "PLA" bei Bambu Lab), bleibt sichtbar, ist aber nicht waehlbar.
export function WishlistMaterialSelect({ materials, manufacturerId, value, onChange, className }: WishlistMaterialSelectProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const offered = availableMaterialsFor([...materials], manufacturerId || null);
  const stale = value !== "" && !offered.some((material) => material.id === value) ? materials.find((material) => material.id === value) : undefined;
  const entries = [...offered.map((material) => ({ material, offered: true })), ...(stale ? [{ material: stale, offered: false }] : [])];

  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
      {t("spools.material")}
      <select value={value} onChange={(event) => onChange(event.target.value)} className={className}>
        <option value="">{t("wishlist.anyMaterial")}</option>
        {sortAlphabetically(entries, (entry) => entry.material.name, i18n.language).map((entry) => (
          <option key={entry.material.id} value={entry.material.id} disabled={!entry.offered}>
            {entry.offered ? entry.material.name : t("wishlist.materialNotInRange", { material: entry.material.name })}
          </option>
        ))}
      </select>
    </label>
  );
}
