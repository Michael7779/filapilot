import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { PrinterCameraInput, PrinterPublic } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";

interface PrinterCameraModalProps {
  printer: PrinterPublic;
  onClose: () => void;
  onSaved: (printer: PrinterPublic) => void;
}

const inputClass = "rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";
const labelClass = "flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]";

// IP-Adresse und Access Code fuer das Kamerabild. Der gespeicherte Access Code wird nie angezeigt.
export function PrinterCameraModal({ printer, onClose, onSaved }: PrinterCameraModalProps): React.JSX.Element {
  const { t } = useTranslation();
  const [ipAddress, setIpAddress] = useState(printer.cameraIpAddress ?? "");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function send(init: RequestInit): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onSaved(await apiRequest<PrinterPublic>(`/printers/${printer.id}/camera`, init));
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("printers.camera.saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!ipAddress.trim() || (!printer.hasCamera && !accessCode.trim())) {
      setError(t("printers.fieldsRequired"));
      return;
    }
    const input: PrinterCameraInput = { ipAddress: ipAddress.trim(), ...(accessCode.trim() ? { accessCode: accessCode.trim() } : {}) };
    void send({ method: "PUT", body: JSON.stringify(input) });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90dvh] w-full max-w-[420px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 className="text-lg font-bold">{t("printers.camera.title", { name: printer.name })}</h2>
        <p className="text-xs text-[var(--color-text-muted)]">{t("printers.camera.hint")}</p>
        <label className={labelClass}>
          {t("printers.ipAddress")}
          <input
            type="text"
            inputMode="decimal"
            value={ipAddress}
            placeholder={t("printers.camera.ipPlaceholder")}
            onChange={(event) => setIpAddress(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className={labelClass}>
          {t("printers.accessCode")}
          <input
            type="password"
            autoComplete="off"
            value={accessCode}
            placeholder={printer.hasCamera ? t("printers.accessCodeUnchanged") : ""}
            onChange={(event) => setAccessCode(event.target.value)}
            className={inputClass}
          />
        </label>
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-1 flex flex-wrap justify-end gap-2">
          {printer.hasCamera && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void send({ method: "DELETE" })}
              className="mr-auto rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium text-[var(--color-danger)]"
            >
              {t("printers.camera.remove")}
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
