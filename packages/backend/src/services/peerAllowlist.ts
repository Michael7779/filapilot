// Was eine verbundene Installation aufrufen darf. Alles, was hier nicht steht, gibt es fuer sie nicht (404) - viele Routen stehen
// sonst jedem angemeldeten Konto offen (Lager anlegen, Hersteller anlegen, ganze Wunschliste). Eine neue Route ist damit von selbst
// gesperrt. Die Lager-Rolle prueft die Route zusaetzlich wie bei jedem Konto.

// Was die Person dafuer beim Gastgeber freigeschaltet haben muss
export type PeerNeed = "none" | "inventory" | "catalog" | "printers" | "camera" | "light" | "filamentOrder" | "sizzleOrder";

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Rule = [Method, string, PeerNeed];

const RULES: Rule[] = [
  ["GET", "/inventories", "none"],

  ["GET", "/spools", "inventory"],
  ["GET", "/spools/price-suggestions", "inventory"],
  ["GET", "/spools/export", "inventory"],
  ["GET", "/spools/photo-settings", "inventory"],
  ["GET", "/spools/:id", "inventory"],
  ["GET", "/spools/:id/history", "inventory"],
  ["GET", "/spools/:id/photo", "inventory"],
  ["POST", "/spools", "inventory"],
  ["PATCH", "/spools/:id", "inventory"],
  ["DELETE", "/spools/:id", "inventory"],
  ["POST", "/spools/:id/archive", "inventory"],
  ["POST", "/spools/:id/unarchive", "inventory"],
  ["POST", "/spools/:id/mark-opened", "inventory"],
  ["POST", "/spools/:id/drying", "inventory"],
  ["POST", "/spools/:id/weigh", "inventory"],
  ["PUT", "/spools/:id/photo", "inventory"],
  ["DELETE", "/spools/:id/photo", "inventory"],
  ["POST", "/spools/bulk", "inventory"],
  ["PATCH", "/spools/bulk", "inventory"],
  ["POST", "/spools/bulk/state", "inventory"],
  ["POST", "/spools/move", "inventory"],

  ["GET", "/stats/consumption", "inventory"],
  ["GET", "/stats/consumption/export", "inventory"],
  ["GET", "/print-jobs", "inventory"],

  ["GET", "/materials", "catalog"],
  ["GET", "/manufacturers", "catalog"],
  ["GET", "/custom-field-definitions", "catalog"],
  ["GET", "/material-profiles", "catalog"],

  ["GET", "/printers", "printers"],
  ["GET", "/printers/:id/status", "printers"],
  ["GET", "/printers/:id/ams-slots", "printers"],
  ["PUT", "/printers/:id/ams-slots/:number", "printers"],
  ["GET", "/printers/:id/camera/frame", "camera"],
  ["POST", "/printers/:id/light", "light"],

  ["GET", "/wishlist", "filamentOrder"],
  ["GET", "/wishlist/people", "filamentOrder"],
  ["GET", "/wishlist/costs", "filamentOrder"],
  ["GET", "/wishlist/availability", "filamentOrder"],
  ["POST", "/wishlist", "filamentOrder"],
  ["PATCH", "/wishlist/bulk", "filamentOrder"],
  ["PATCH", "/wishlist/:id", "filamentOrder"],
  ["DELETE", "/wishlist/:id", "filamentOrder"],
  ["DELETE", "/wishlist/done", "filamentOrder"],
  ["PUT", "/wishlist/costs/:id", "filamentOrder"],
  ["POST", "/wishlist/taken", "filamentOrder"],
  ["POST", "/wishlist/release", "filamentOrder"],

  ["GET", "/sizzle/products", "sizzleOrder"],
  ["GET", "/sizzle/products/refresh", "sizzleOrder"],
  ["GET", "/sizzle/wishes", "sizzleOrder"],
  ["GET", "/sizzle/costs", "sizzleOrder"],
  ["POST", "/sizzle/wishes", "sizzleOrder"],
  ["PATCH", "/sizzle/wishes/:id", "sizzleOrder"],
  ["DELETE", "/sizzle/wishes/:id", "sizzleOrder"]
];

const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

const COMPILED = RULES.map(([method, path, need]) => ({
  method,
  need,
  // nur die festen Platzhalter aus der Liste oben, nie Eingaben
  // eslint-disable-next-line security/detect-non-literal-regexp
  pattern: new RegExp(`^${path.replaceAll(":id", UUID).replaceAll(":number", "\\d{1,3}")}$`)
}));

// Nur Buchstaben, Ziffern, "-" und "_" je Abschnitt: keine Punkte (".."), keine Prozent-Kodierung, keine doppelten Schraegstriche.
export function isPlainPath(path: string): boolean {
  return path.split("/").slice(1).every((segment) => /^[A-Za-z0-9_-]+$/.test(segment)) && path.startsWith("/");
}

// Die noetige Freigabe - oder null, wenn die Gegenstelle diese Route nicht aufrufen darf.
export function peerNeedFor(method: string, path: string): PeerNeed | null {
  if (!isPlainPath(path)) {
    return null;
  }
  return COMPILED.find((rule) => rule.method === method && rule.pattern.test(path))?.need ?? null;
}
