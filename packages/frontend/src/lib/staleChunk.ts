const STORAGE_KEY = "filapilot-nachgeladen";
const MIN_GAP_MS = 60_000;

export interface StaleChunkDependencies {
  read: (key: string) => string | null;
  write: (key: string, value: string) => void;
  reload: () => void;
  now: () => number;
}

// Laedt die Seite neu, wenn eine nachzuladende Teil-Datei fehlt (die App wurde inzwischen aktualisiert). Hoechstens einmal
// je Minute, damit ein anderer Fehler (z.B. Netz weg) keine Endlosschleife ausloest.
export function reloadOnceForStaleChunk(deps: StaleChunkDependencies): boolean {
  const last = Number(deps.read(STORAGE_KEY));
  if (last > 0 && deps.now() - last < MIN_GAP_MS) {
    return false;
  }
  deps.write(STORAGE_KEY, String(deps.now()));
  deps.reload();
  return true;
}
