import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { inputClass, labelClass } from "./fieldClasses.js";

interface CodeStepProps {
  code: string;
  setCode: (value: string) => void;
  busy: boolean;
  handleCode: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  handleResend: () => Promise<void>;
  close: () => void;
}

export function CodeStep({ code, setCode, busy, handleCode, handleResend, close }: CodeStepProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <form onSubmit={(event) => void handleCode(event)} className="flex flex-col gap-3">
      <p className="text-sm text-[var(--color-text-secondary)]">{t("bambu.codeHint")}</p>
      <label className={labelClass}>
        {t("bambu.code")}
        <input type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleResend()}
          className="text-xs font-medium disabled:opacity-60"
          style={{ color: "var(--accent)" }}
        >
          {t("bambu.resend")}
        </button>
        <div className="flex gap-2">
        <button type="button" onClick={close} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
          {t("common.cancel")}
        </button>
        <button
          type="submit"
          disabled={busy || code.trim().length < 4}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {t("bambu.continue")}
        </button>
        </div>
      </div>
    </form>
  );
}
