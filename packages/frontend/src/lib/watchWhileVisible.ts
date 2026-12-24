interface VisiblePage {
  visibilityState: DocumentVisibilityState;
  addEventListener: (type: "visibilitychange", listener: () => void) => void;
  removeEventListener: (type: "visibilitychange", listener: () => void) => void;
}

// Ruft check regelmaessig auf, aber nur solange die Seite sichtbar ist, und sofort bei der Rueckkehr in den Vordergrund.
// Liefert die Funktion zum Abmelden.
export function watchWhileVisible(check: () => void, intervalMs: number, page: VisiblePage): () => void {
  const checkIfVisible = (): void => {
    if (page.visibilityState === "visible") {
      check();
    }
  };
  const timer = setInterval(checkIfVisible, intervalMs);
  page.addEventListener("visibilitychange", checkIfVisible);
  return () => {
    clearInterval(timer);
    page.removeEventListener("visibilitychange", checkIfVisible);
  };
}
