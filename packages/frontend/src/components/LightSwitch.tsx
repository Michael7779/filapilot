import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { apiRequest, ApiRequestError } from "../lib/api.js";

// So lange wird auf die Rueckmeldung des Druckers gewartet, bevor ein Hinweis erscheint.
const ANSWER_WAIT_MS = 8000;

// Schiebeschalter: Knopf links und grau = aus, rechts und gruen = an.
function Track({ on }: { on: boolean }): React.JSX.Element {
  return (
    <span
      className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 ${on ? "justify-end bg-[var(--color-ams-active)]" : "justify-start bg-[var(--color-border-strong)]"}`}
      aria-hidden="true"
    >
      <span data-knob={on ? "on" : "off"} className="size-4 rounded-full bg-white shadow" />
    </span>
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

  const name = t("printers.values.chamberLight");
  const state = t(on ? "printers.values.stateOn" : "printers.values.stateOff");

  return (
    <div className="flex flex-col gap-1">
      {canControl ? (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={name}
          onClick={() => void toggle()}
          disabled={wanted !== null}
          className="flex w-fit items-center gap-2 rounded-lg py-1 text-xs font-medium disabled:opacity-60"
        >
          <span className="text-[var(--color-text-secondary)]">{name}</span>
          <Track on={on} />
          <span className={on ? "font-semibold text-[var(--color-ams-active-text)]" : "text-[var(--color-text-muted)]"}>{state}</span>
        </button>
      ) : (
        <span className="text-xs font-medium text-[var(--color-text-secondary)]">{`${name}: ${state}`}</span>
      )}
      {message && <p className="text-xs text-[var(--color-danger)]">{message}</p>}
    </div>
  );
}
