import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiRequest, ApiRequestError } from "../lib/api.js";

// So lange wird auf die Rueckmeldung des Druckers gewartet, bevor ein Hinweis erscheint.
const ANSWER_WAIT_MS = 8000;

function BulbIcon({ on }: { on: boolean }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M12 3 a6 6 0 0 0 -3.5 10.9 V16 h7 v-2.1 A6 6 0 0 0 12 3 Z M9.5 19 h5 M10.5 21.5 h3" />
    </svg>
  );
}

// Kammerlicht: zeigt den vom Drucker gemeldeten Zustand; mit Schreibrecht schaltet ein Tippen um.
export function LightSwitch({ printerId, on, canControl }: { printerId: string; on: boolean; canControl: boolean }): React.JSX.Element {
  const { t } = useTranslation();
  // Gewuenschter Zustand, solange der Drucker ihn noch nicht gemeldet hat
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (wanted === null) {
      return undefined;
    }
    if (wanted === on) {
      setWanted(null);
      setMessage(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      setWanted(null);
      setMessage(t("printers.values.lightNoAnswer"));
    }, ANSWER_WAIT_MS);
    return () => clearTimeout(timer);
  }, [wanted, on, t]);

  async function toggle(): Promise<void> {
    setMessage(null);
    setWanted(!on);
    try {
      await apiRequest<{ sent: boolean }>(`/printers/${printerId}/light`, { method: "POST", body: JSON.stringify({ on: !on }) });
    } catch (err) {
      setWanted(null);
      setMessage(err instanceof ApiRequestError ? err.message : t("printers.values.lightFailed"));
    }
  }

  const label = t(on ? "printers.values.lightOn" : "printers.values.lightOff");
  const look = `flex w-fit items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
    on ? "border-[var(--color-ams-active)] text-[var(--color-ams-active-text)]" : "border-[var(--color-border)] text-[var(--color-text-secondary)]"
  }`;

  return (
    <div className="flex flex-col gap-1">
      {canControl ? (
        <button type="button" onClick={() => void toggle()} disabled={wanted !== null} aria-pressed={on} className={`${look} disabled:opacity-60`}>
          <BulbIcon on={on} />
          {label}
        </button>
      ) : (
        <span className={look}>
          <BulbIcon on={on} />
          {label}
        </span>
      )}
      {message && <p className="text-xs text-[var(--color-danger)]">{message}</p>}
    </div>
  );
}
