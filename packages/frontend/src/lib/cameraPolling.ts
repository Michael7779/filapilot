// Holt das Kamerabild immer wieder: erst wenn eines da ist, wird nach einer Pause das naechste angefragt.
const FRAME_DELAY_MS = 2000;
const ERROR_DELAY_MS = 10_000;

export interface CameraPollingOptions<Frame> {
  fetchFrame: () => Promise<Frame>;
  onFrame: (frame: Frame) => void;
  onError: (message: string) => void;
  // Verdeckte Seite (anderer Tab, Handy gesperrt): nichts laden, damit die Verbindung zum Drucker enden kann.
  isHidden: () => boolean;
}

// Gibt die Funktion zum Beenden zurueck.
export function startCameraPolling<Frame>(options: CameraPollingOptions<Frame>): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function schedule(delayMs: number): void {
    if (!stopped) {
      timer = setTimeout(() => void next(), delayMs);
    }
  }

  async function next(): Promise<void> {
    if (options.isHidden()) {
      schedule(FRAME_DELAY_MS);
      return;
    }
    try {
      const frame = await options.fetchFrame();
      if (!stopped) {
        options.onFrame(frame);
        schedule(FRAME_DELAY_MS);
      }
    } catch (err) {
      if (!stopped) {
        options.onError(err instanceof Error ? err.message : String(err));
        schedule(ERROR_DELAY_MS);
      }
    }
  }

  void next();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
