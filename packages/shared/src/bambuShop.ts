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

// Adresse einer bestimmten Variante (Farbe/Lieferform) auf der Produktseite. Die Nummer stammt aus der gelesenen Shop-Seite und wird
// hier nochmals geprueft (nur Ziffern); ohne gueltige Nummer fuehrt die Adresse auf die Produktseite.
export function bambuShopVariantUrl(handle: string, variantId: string | null): string {
  const base = bambuShopProductUrl(handle);
  return variantId !== null && /^\d{1,20}$/.test(variantId) ? `${base}?id=${variantId}` : base;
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
  // Nummer der Variante im Shop (fuer den Link direkt auf diese Farbe); null, wenn die Seite keine nennt
  id: string | null;
  // Termin (ISO), ab dem der Shop eine ausverkaufte Variante voraussichtlich wieder versendet; null, wenn er keinen nennt
  restockAt: string | null;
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

// Die Varianten der Produktseite, die zu Farbe und Lieferform des Wunsches passen (leer, wenn nichts bekannt ist)
export function matchingShopVariants(item: AvailabilitySubject, state: BambuShopState | null | undefined): ShopVariant[] {
  const handle = bambuShopHandle(item.manufacturerName, item.materialName);
  const product = handle && state ? state.products[handle] : undefined;
  if (!product || !item.colorName) {
    return [];
  }
  const wanted = shopColorKey(item.colorName);
  return product.variants.filter(
    (variant) => variant.color !== null && shopColorKey(variant.color) === wanted && (item.delivery === "ANY" || variant.delivery === null || variant.delivery === item.delivery)
  );
}

export function wishlistAvailability(item: AvailabilitySubject, state: BambuShopState | null | undefined): WishlistAvailability {
  const handle = bambuShopHandle(item.manufacturerName, item.materialName);
  if (!handle || !state?.products[handle] || !item.colorName) {
    return "UNKNOWN";
  }
  const matches = matchingShopVariants(item, state);
  if (matches.length === 0) {
    return "NOT_LISTED";
  }
  return matches.some((variant) => variant.available) ? "IN_STOCK" : "SOLD_OUT";
}

// Was die Wunschliste zu einem Wunsch aus dem Shop zeigt: Lieferbarkeit, Link und (bei ausverkauft) der Termin der Wiederverfuegbarkeit
export interface WishlistShopInfo {
  availability: WishlistAvailability;
  // Seite im Shop: direkt auf die Variante, wenn bekannt, sonst die Produktseite; null ohne bekannte Produktseite
  url: string | null;
  // Fruehester genannter Termin (ISO) in der Zukunft; nur bei ausverkauft und nur, wenn der Shop einen nennt
  restockAt: string | null;
}

function earliestFutureRestock(variants: readonly ShopVariant[], now: number): string | null {
  let best: { time: number; iso: string } | null = null;
  for (const variant of variants) {
    const time = variant.restockAt === null ? Number.NaN : Date.parse(variant.restockAt);
    if (!variant.available && time > now && (best === null || time < best.time)) {
      best = { time, iso: variant.restockAt ?? "" };
    }
  }
  return best?.iso ?? null;
}

export function wishlistShopInfo(item: AvailabilitySubject, state: BambuShopState | null | undefined, now: number = Date.now()): WishlistShopInfo {
  const availability = wishlistAvailability(item, state);
  const handle = bambuShopHandle(item.manufacturerName, item.materialName);
  if (!handle) {
    return { availability, url: null, restockAt: null };
  }
  const matches = matchingShopVariants(item, state);
  // Bei mehreren passenden Varianten (Lieferform "egal") zeigt der Link auf eine lieferbare, sonst auf die erste
  const target = matches.find((variant) => variant.available) ?? matches[0];
  return {
    availability,
    url: bambuShopVariantUrl(handle, target?.id ?? null),
    restockAt: availability === "SOLD_OUT" ? earliestFutureRestock(matches, now) : null
  };
}
