import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import type { Settings } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../../lib/api.js";
import { SectionCard, Field, inputClass } from "./SettingsParts.js";

export function SmtpSettingsSection({ settings }: { settings: Settings }): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [host, setHost] = useState(settings.smtp?.host ?? "");
  const [port, setPort] = useState(settings.smtp ? String(settings.smtp.port) : "587");
  const [secure, setSecure] = useState(settings.smtp?.secure ?? false);
  const [username, setUsername] = useState(settings.smtp?.username ?? "");
  const [fromAddress, setFromAddress] = useState(settings.smtp?.fromAddress ?? "");
  const [password, setPassword] = useState("");
  const [smtpSaved, setSmtpSaved] = useState(settings.smtp !== null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleTest(): Promise<void> {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(
        await apiRequest<{ ok: boolean; message: string | null }>("/settings/smtp-test", {
          method: "POST"
        })
      );
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof ApiRequestError ? err.message : t("settings.saveFailed")
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      if (!host.trim() || !username.trim() || !fromAddress.trim() || !password.trim()) {
        setMessage(t("settings.smtpIncomplete"));
        setSaving(false);
        return;
      }
      await apiRequest<Settings>("/settings", {
        method: "PATCH",
        body: JSON.stringify({
          smtp: {
            host: host.trim(),
            port: Number(port),
            secure,
            username: username.trim(),
            fromAddress: fromAddress.trim(),
            password
          }
        })
      });
      setPassword("");
      setTestResult(null);
      setSmtpSaved(true);
      setMessage(t("common.saved"));
    } catch (err) {
      setMessage(err instanceof ApiRequestError ? err.message : t("settings.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title={t("settings.smtp")}>
      <p className="text-xs text-[var(--color-text-muted)]">{t("settings.smtpHint")}</p>
      <form onSubmit={(event) => void handleSubmit(event)} className="flex max-w-md flex-col gap-3">
        <Field label={t("settings.smtpHost")}>
          <input type="text" value={host} onChange={(e) => setHost(e.target.value)} className={inputClass} />
        </Field>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Field label={t("settings.smtpPort")}>
            <input
              type="number"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label={t("settings.smtpEncryption")}>
            <select
              value={secure ? "SSL" : "STARTTLS"}
              onChange={(e) => {
                const useSsl = e.target.value === "SSL";
                setSecure(useSsl);
                setPort(useSsl ? "465" : "587");
              }}
              className={inputClass}
            >
              {sortAlphabetically(
                [
                  { value: "STARTTLS", label: t("settings.smtpEncryptionStarttls") },
                  { value: "SSL", label: t("settings.smtpEncryptionSsl") }
                ],
                (option) => option.label,
                i18n.language
              ).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t("settings.smtpUsername")}>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t("settings.smtpFromAddress")}>
          <input
            type="email"
            value={fromAddress}
            onChange={(e) => setFromAddress(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t("settings.smtpPassword")}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={settings.smtp ? t("settings.smtpPasswordPlaceholder") : ""}
            className={inputClass}
          />
        </Field>
        {message && <p className="text-sm text-[var(--color-text-secondary)]">{message}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="w-fit rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {t("common.save")}
          </button>
          <button
            type="button"
            disabled={testing || !smtpSaved}
            onClick={() => void handleTest()}
            className="w-fit rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium disabled:opacity-60"
          >
            {t("settings.smtpTest")}
          </button>
        </div>
        {!smtpSaved && (
          <p className="text-xs text-[var(--color-text-muted)]">{t("settings.smtpTestSaveFirst")}</p>
        )}
        {testResult && (
          <p
            className="text-sm"
            style={{ color: testResult.ok ? "var(--color-success)" : "var(--color-danger)" }}
          >
            {testResult.ok ? t("settings.smtpTestOk") : t("settings.smtpTestFailed", { reason: testResult.message })}
          </p>
        )}
      </form>
    </SectionCard>
  );
}
