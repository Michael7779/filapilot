// Lieferbarkeit im Bambu-Lab-EU-Shop (eu.store.bambulab.com): welche Produktseite zu welchem Material gehoert, wie ein Eintrag der
// Seite (z.B. "PLA Matte - Anthrazit (11101) / Nachfuellung / 1 kg") gelesen wird und ob ein Wunsch danach lieferbar ist.
// Reine Funktionen ohne Netz - der Abruf selbst steht im Backend (bambuShopService.ts).

export const BAMBU_MANUFACTURER_NAME = "Bambu Lab";

// Material (wie in den Stammdaten) -> Name der Produktseite. Nur Seiten, die geprueft wurden und Varianten liefern; fuer alles
// andere zeigt FilaPilot keine Lieferbarkeit an (statt zu raten).
const BAMBU_SHOP_HANDLES: Readonly<Record<string, string>> = {
  ABS: "abs-filament",
  ASA: "asa-filament",
  "PAHT-CF": "paht-cf",
  PC: "pc-filament",
  "PC FR": "pc-fr",
  "PETG Basic": "petg-basic",
  "PETG Matte": "petg-matte",
  "PETG Translucent": "petg-translucent",
  "PETG-CF": "petg-cf",
  "PLA Aero": "pla-aero",
  "PLA Basic": "pla-basic-filament",
  "PLA Basic Gradient": "pla-basic-gradient",
  "PLA Galaxy": "pla-galaxy",
  "PLA Glow": "pla-glow",
  "PLA Marble": "pla-marble",
  "PLA Matte": "pla-matte",
  "PLA Metal": "pla-metal",
  "PLA Pure": "pla-pure",
  "PLA Silk Multi-Color": "pla-silk-multi-color",
  "PLA Silk+": "pla-silk-upgrade",
  "PLA Sparkle": "pla-sparkle",
  "PLA Tough+": "pla-tough-upgrade",
  "PLA Translucent": "pla-translucent",
  "PLA Wood": "pla-wood",
  "PLA-CF": "pla-cf",
  PVA: "pva",
  "TPU 95A HF": "tpu-95a-hf",
  "TPU for AMS": "tpu-for-ams"
};

export const BAMBU_SHOP_ORIGIN = "https://eu.store.bambulab.com";

// Adresse der Produktseite (deutsch) - der Name stammt immer aus der festen Liste oben, nie aus einer Eingabe.
export function bambuShopProductUrl(handle: string): string {
  return `${BAMBU_SHOP_ORIGIN}/de/products/${handle}`;
}

export function bambuShopHandle(manufacturerName: string | null | undefined, materialName: string | null | undefined): string | null {
  if (manufacturerName?.trim() !== BAMBU_MANUFACTURER_NAME || !materialName) {
    return null;
  }
  return Object.hasOwn(BAMBU_SHOP_HANDLES, materialName.trim()) ? (BAMBU_SHOP_HANDLES[materialName.trim()] ?? null) : null;
}

export const BAMBU_SHOP_HANDLE_LIST: readonly string[] = [...new Set(Object.values(BAMBU_SHOP_HANDLES))];

export type ShopDelivery = "SPOOL" | "REFILL";

// Eine Variante einer Produktseite
export interface ShopVariant {
  color: string | null;
  delivery: ShopDelivery | null;
  priceCents: number;
  available: boolean;
}

export interface ShopProductState {
  checkedAt: string;
  variants: ShopVariant[];
}

// Stand der letzten Abfrage je Produktseite (im Speicher des Servers)
export interface BambuShopState {
  checkedAt: string | null;
  products: Record<string, ShopProductState>;
}

export const EMPTY_BAMBU_SHOP_STATE: BambuShopState = { checkedAt: null, products: {} };

// Farbname fuer den Vergleich: Gross-/Kleinschreibung, Umlaute, Leerzeichen und Satzzeichen sind egal ("Weiß" = "weiss").
export function shopColorKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

// "PLA Matte - Anthrazit (11101) / Nachfuellung / 1 kg" -> Farbe "Anthrazit", Lieferform REFILL. Die Farbe ist der Teil mit der
// Farbnummer in Klammern; Lieferform: "Nachfuell..."/"Refill" bzw. "...Spule"/"Spool".
export function parseShopVariantName(name: string): { color: string | null; delivery: ShopDelivery | null } {
  const dash = name.indexOf(" - ");
  const rest = dash >= 0 ? name.slice(dash + 3) : name;
  let color: string | null = null;
  let delivery: ShopDelivery | null = null;
  for (const segment of rest.split("/").map((part) => part.trim())) {
    const open = segment.lastIndexOf("(");
    if (color === null && open >= 0 && /^\(\s*\d{4,6}\s*\)$/.test(segment.slice(open))) {
      color = segment.slice(0, open).trim() || null;
    } else if (/nachf|refill/i.test(segment)) {
      delivery = "REFILL";
    } else if (/spule|spool/i.test(segment)) {
      delivery = "SPOOL";
    }
  }
  return { color, delivery };
}

// IN_STOCK lieferbar, SOLD_OUT im Shop ausverkauft, NOT_LISTED Farbe/Lieferform im Shop nicht gefunden,
// UNKNOWN nichts bekannt (kein Bambu-Material, keine Farbe oder noch nicht abgefragt)
export type WishlistAvailability = "IN_STOCK" | "SOLD_OUT" | "NOT_LISTED" | "UNKNOWN";

export interface AvailabilitySubject {
  manufacturerName: string | null;
  materialName: string | null;
  colorName: string | null;
  delivery: "ANY" | ShopDelivery;
}

export function wishlistAvailability(item: AvailabilitySubject, state: BambuShopState | null | undefined): WishlistAvailability {
  const handle = bambuShopHandle(item.manufacturerName, item.materialName);
  const product = handle && state ? state.products[handle] : undefined;
  if (!product || !item.colorName) {
    return "UNKNOWN";
  }
  const wanted = shopColorKey(item.colorName);
  const matches = product.variants.filter(
    (variant) => variant.color !== null && shopColorKey(variant.color) === wanted && (item.delivery === "ANY" || variant.delivery === null || variant.delivery === item.delivery)
  );
  if (matches.length === 0) {
    return "NOT_LISTED";
  }
  return matches.some((variant) => variant.available) ? "IN_STOCK" : "SOLD_OUT";
}
