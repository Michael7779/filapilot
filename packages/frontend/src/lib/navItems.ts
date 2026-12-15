import type { UserAccess } from "@filapilot/shared";

// area: zu welcher Freigabe der Punkt gehoert (null = immer sichtbar, z.B. Einstellungen mit dem eigenen Konto)
// bottom: ob der Punkt auch in der unteren Leiste des Smartphones steht (dort ist nur Platz fuer sieben; der Vergleich ist ueber das Dashboard erreichbar)
export const NAV_ITEMS = [
  { key: "dashboard", href: "/", enabled: true, area: "filament", bottom: true },
  { key: "spools", href: "/spools", enabled: true, area: "filament", bottom: true },
  { key: "printers", href: "/printers", enabled: true, area: "filament", bottom: true },
  { key: "stats", href: "/stats", enabled: true, area: "filament", bottom: true },
  { key: "compare", href: "/vergleich", enabled: true, area: "filament", bottom: false },
  { key: "wunschliste", href: "/wunschliste", enabled: true, area: "filament", bottom: true },
  { key: "sizzle", href: "/sizzle", enabled: true, area: "sizzle", bottom: true },
  { key: "settings", href: "/settings", enabled: true, area: null, bottom: true }
] as const;

export type NavKey = (typeof NAV_ITEMS)[number]["key"];
export type NavItem = (typeof NAV_ITEMS)[number];

// Die Menuepunkte, die zu den Freigaben des Kontos passen. Das ist nur die Anzeige - durchgesetzt wird es auf dem Server.
export function visibleNavItems(access: UserAccess): NavItem[] {
  return NAV_ITEMS.filter((item) => item.area === null || access[item.area]);
}

// Die Punkte der unteren Leiste auf dem Smartphone
export function bottomNavItems(access: UserAccess): NavItem[] {
  return visibleNavItems(access).filter((item) => item.bottom);
}

// Startseite nach der Anmeldung: die erste freigegebene
export function homePath(access: UserAccess): string {
  if (access.filament) {
    return "/";
  }
  return access.sizzle ? "/sizzle" : "/settings";
}

export function isNavActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
