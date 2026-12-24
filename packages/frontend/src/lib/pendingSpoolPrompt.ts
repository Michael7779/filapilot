// Wann sich die Rueckfrage zu neuen Cloud-Spulen von selbst oeffnet, obwohl niemand "Aus Cloud aktualisieren" geklickt hat.
// Je Lager wird gemerkt, zu wie vielen wartenden Spulen schon gefragt wurde - nur im Arbeitsspeicher, also bis zum
// naechsten Laden der Seite. So kommt das Fenster nach "Spaeter entscheiden" nicht sofort wieder.
const prompted = new Map<string, number>();

// Die Frage wurde gerade gezeigt (auch nach einem Abgleich von Hand); count = 0 heisst: nichts mehr offen.
export function notePendingPrompted(inventoryId: string, count: number): void {
  prompted.set(inventoryId, count);
}

// true = jetzt fragen (und gleich vermerken, damit ein fehlgeschlagener Abgleich nicht jede Minute wiederholt wird).
// blocked: ein anderes Fenster ist offen oder ein Abgleich laeuft schon - dann beim naechsten Mal.
export function claimPendingPrompt(inventoryId: string, pending: number, blocked: boolean): boolean {
  const asked = prompted.get(inventoryId) ?? 0;
  if (pending < asked) {
    prompted.set(inventoryId, pending);
  }
  if (blocked || pending <= asked) {
    return false;
  }
  prompted.set(inventoryId, pending);
  return true;
}

export interface SeenSync {
  inventoryId: string;
  lastSyncAt: string | null;
}

// Hat seit dem letzten gesehenen Stand ein weiterer Abgleich desselben Lagers stattgefunden?
export function isNewSync(previous: SeenSync | null, current: SeenSync): boolean {
  return previous?.inventoryId === current.inventoryId && previous.lastSyncAt !== current.lastSyncAt;
}
