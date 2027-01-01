import type { FormEvent, RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { BambuRegion } from "@filapilot/shared";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { inputClass, labelClass } from "./fieldClasses.js";

const REGIONS: BambuRegion[] = ["global", "china"];

interface LoginStepProps {
  account: string;
  setAccount: (value: string) => void;
  password: string;
  setPassword: (value: string) => void;
  region: BambuRegion;
  setRegion: (value: BambuRegion) => void;
  remember: boolean;
  setRemember: (value: boolean) => void;
  isOwner: boolean;
  busy: boolean;
  fileInput: RefObject<HTMLInputElement | null>;
  handleLogin: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  handleFile: (file: File | undefined) => Promise<void>;
  close: () => void;
  // Nur bei abgelaufener Verbindung und nur fuer den Besitzer: den Hinweis samt Verbindung entfernen
  onRemove?: (() => void) | undefined;
}

export function LoginStep(props: LoginStepProps): React.JSX.Element {
  const { account, setAccount, password, setPassword, region, setRegion, remember, setRemember } = props;
  const { isOwner, busy, fileInput, handleLogin, handleFile, close, onRemove } = props;
  const { t, i18n } = useTranslation();
  const regionLabel = (value: BambuRegion): string => t(`bambu.region.${value}`);
  return (
    <form onSubmit={(event) => void handleLogin(event)} className="flex flex-col gap-3">
      {onRemove && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-[var(--color-danger)]">
          <span>{t("bambu.expiredShort")}</span>
          <button type="button" disabled={busy} onClick={onRemove} className="text-xs font-medium underline disabled:opacity-60">
            {t("bambu.removeConnection")}
          </button>
        </p>
      )}
      <p className="text-sm text-[var(--color-text-secondary)]">{t("bambu.intro")}</p>
      <label className={labelClass}>
        {t("bambu.account")}
        <input type="text" autoComplete="username" value={account} onChange={(event) => setAccount(event.target.value)} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t("bambu.password")}
        <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} />
      </label>
      <label className={labelClass}>
        {t("bambu.regionLabel")}
        <select value={region} onChange={(event) => setRegion(event.target.value as BambuRegion)} className={inputClass}>
          {sortAlphabetically(REGIONS, regionLabel, i18n.language).map((value) => (
            <option key={value} value={value}>
              {regionLabel(value)}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-[var(--color-text-muted)]">{t("bambu.privacy")}</p>
      {isOwner && (
        <label className="flex items-start gap-2 text-sm text-[var(--color-text-secondary)]">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="mt-1" />
          <span>
            {t("bambu.remember")}
            <span className="block text-xs text-[var(--color-text-muted)]">{t("bambu.rememberHint")}</span>
          </span>
        </label>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={() => fileInput.current?.click()} className="text-xs font-medium" style={{ color: "var(--accent)" }}>
          {t("bambu.useFile")}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(event) => {
            void handleFile(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <div className="flex gap-2">
          <button type="button" onClick={close} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={busy || !account.trim() || !password}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {busy ? t("common.loading") : t("bambu.signIn")}
          </button>
        </div>
      </div>
    </form>
  );
}
