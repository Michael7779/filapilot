import { useEffect, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

const secondaryButton = "rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium";
const primaryButton = "rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60";

interface DialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  error?: string | null;
  // Ohne submit gibt es nur "Schliessen"
  submit?: { label: string; disabled?: boolean; onSubmit: () => void };
  wide?: boolean;
}

// Dialog der Verbindungs- und Umzugs-Ansichten: ESC schliesst, lange Inhalte scrollen.
export function Dialog({ title, onClose, children, error, submit, wide = false }: DialogProps): React.JSX.Element {
  const { t } = useTranslation();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    submit?.onSubmit();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-label={title}
        className={`flex max-h-[90dvh] w-full flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6 ${wide ? "max-w-[560px]" : "max-w-[420px]"}`}
      >
        <h2 className="text-lg font-bold">{title}</h2>
        {children}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>
            {submit ? t("common.cancel") : t("common.close")}
          </button>
          {submit && (
            <button type="submit" disabled={submit.disabled} className={primaryButton} style={{ backgroundColor: "var(--accent)" }}>
              {submit.label}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
