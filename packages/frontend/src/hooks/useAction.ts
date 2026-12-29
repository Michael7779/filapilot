import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiRequestError } from "../lib/api.js";

export interface Action {
  busy: boolean;
  error: string | null;
  // Fuehrt einen Aufruf aus; ein Fehler landet als Meldung in error
  run: (task: () => Promise<void>) => Promise<void>;
}

export function useAction(): Action {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("connections.failed"));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run };
}
