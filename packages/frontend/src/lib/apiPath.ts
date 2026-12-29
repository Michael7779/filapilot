// Zeigt eine Seite etwas aus einer verbundenen Installation (ein Lager von dort oder die Sammelbestellung dort), gehen ihre Anfragen
// an den Weiterleiter (/api/remote/<Verbindung>/...). Alles andere bleibt immer beim eigenen Server.

interface Scope {
  pages: ReadonlySet<string>;
  api: RegExp;
}

const SCOPES = {
  inventory: {
    pages: new Set(["/", "/spools", "/printers", "/stats", "/vergleich"]),
    api: /^\/(spools|printers|print-jobs|stats|materials|manufacturers|custom-field-definitions|material-profiles)(?=[/?]|$)/
  },
  group: {
    pages: new Set(["/wunschliste", "/sizzle"]),
    api: /^\/(wishlist|sizzle|materials|manufacturers)(?=[/?]|$)/
  }
} satisfies Record<string, Scope>;

const connections: Record<keyof typeof SCOPES, string | null> = { inventory: null, group: null };

export function setRemoteConnection(next: string | null): void {
  connections.inventory = next;
}

export function setGroupConnection(next: string | null): void {
  connections.group = next;
}

export function apiPath(path: string, pathname: string = globalThis.location?.pathname ?? "/"): string {
  for (const key of ["inventory", "group"] as const) {
    const connectionId = connections[key];
    if (connectionId && SCOPES[key].pages.has(pathname) && SCOPES[key].api.test(path)) {
      return `/remote/${connectionId}${path}`;
    }
  }
  return path;
}
