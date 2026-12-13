// Wunsch-Art "Zubehoer & Ersatzteile": Regeln fuer den Shop-Link und was die Art eines Wunsches ausschliesst.
// Der Link wird nur gespeichert und angezeigt, nie vom Server abgerufen.

export const MAX_SHOP_URL_CHARS = 500;
const MAX_TITLE_CHARS = 120;

const HTTPS_PREFIX = "https://";

// Nur vollstaendige https-Adressen: kein "javascript:"/"data:", das andere Nutzer anklicken koennten.
export function isSafeShopUrl(value: string): boolean {
  if (value.length > MAX_SHOP_URL_CHARS || !value.toLowerCase().startsWith(HTTPS_PREFIX) || /[\s\\]/.test(value)) {
    return false;
  }
  // Nach "https://" nur Rechnername und optional Port - ein "@" (Zugangsdaten) ist darin nicht erlaubt
  const [authority = ""] = value.slice(HTTPS_PREFIX.length).split(/[/?#]/);
  const [host = "", port, ...rest] = authority.split(":");
  return rest.length === 0 && /^[a-z0-9.-]+$/i.test(host) && (port === undefined || /^\d{1,5}$/.test(port));
}

// Titelvorschlag aus dem letzten Teil der Adresse ("activated-carbon-air-filter" -> "Activated Carbon Air Filter").
export function titleFromShopUrl(value: string): string {
  const trimmed = value.trim();
  if (!isSafeShopUrl(trimmed)) {
    return "";
  }
  const [address = ""] = trimmed.split(/[?#]/);
  // Ohne "https://" steht vorne der Rechnername, danach folgen die Teile des Pfads
  const slug = address.slice(HTTPS_PREFIX.length).split("/").slice(1).filter(Boolean).at(-1) ?? "";
  let decoded: string;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    // Kaputte Prozent-Kodierung: dann gibt es eben keinen Vorschlag
    return "";
  }
  const words = decoded.split(/[-_\s]+/).filter(Boolean);
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
    .slice(0, MAX_TITLE_CHARS)
    .trim();
}

export interface WishlistKindSubject {
  kind: "FILAMENT" | "ACCESSORY";
  shopUrl: string | null;
  materialId: string | null;
  colorName: string | null;
  colorHex: string | null;
  delivery: string;
}

// Was an einem Wunsch nicht zu seiner Art passt (null = alles in Ordnung). Gilt fuer den Stand NACH einer Aenderung.
export function wishlistKindViolation(wish: WishlistKindSubject): string | null {
  if (wish.kind === "FILAMENT") {
    return wish.shopUrl === null ? null : "Einen Shop-Link gibt es nur bei Zubehoer.";
  }
  if (wish.materialId !== null || wish.colorName !== null || wish.colorHex !== null) {
    return "Zubehoer hat weder Material noch Farbe.";
  }
  return wish.delivery === "ANY" ? null : "Zubehoer hat keine Lieferform (Spule oder Nachfuellung).";
}
