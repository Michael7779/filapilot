// Materialnamen kommen aus verschiedenen Quellen und werden dort verschieden geschrieben: die Bambu-Cloud meldet "ASA-Aero",
// Shop und Stammdaten schreiben "ASA Aero". Ein Vergleich Zeichen fuer Zeichen legte daraus zwei Materialien an, und die
// ungeoeffnete Spule im Bestand wurde nicht mehr gefunden.
import { CATALOG_MATERIALS } from "./catalogData.js";

const exactKey = (value: string): string => value.trim().toLowerCase();

// Gross-/Kleinschreibung, Leerzeichen, Binde- und Unterstriche unterscheiden kein Material ("+" dagegen schon: "PLA+").
export function materialKey(name: string): string {
  return name.toLowerCase().replace(/[\s_-]+/g, "");
}

// Der Name, unter dem das Material mitgeliefert wird - null, wenn es keines von diesem Hersteller ist.
export function catalogMaterialName(vendor: string, name: string): string | null {
  const wanted = materialKey(name);
  const found = CATALOG_MATERIALS.find(
    (entry) => entry.manufacturer !== null && exactKey(entry.manufacturer) === exactKey(vendor) && materialKey(entry.name) === wanted
  );
  return found?.name ?? null;
}

interface NamedMaterial {
  name: string;
  manufacturerId: string | null;
}

// Erst das Material des Herstellers, dann ein allgemeines; jeweils zuerst der genaue Name, dann eine andere Schreibweise.
export function pickMaterial<T extends NamedMaterial>(materials: readonly T[], manufacturerId: string | null, name: string): T | undefined {
  const own = manufacturerId === null ? [] : materials.filter((entry) => entry.manufacturerId === manufacturerId);
  const generic = materials.filter((entry) => entry.manufacturerId === null);
  for (const group of [own, generic]) {
    const found = group.find((entry) => exactKey(entry.name) === exactKey(name)) ?? group.find((entry) => materialKey(entry.name) === materialKey(name));
    if (found) {
      return found;
    }
  }
  return undefined;
}
