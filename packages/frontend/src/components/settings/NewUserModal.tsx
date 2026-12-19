import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { UserAccessFields, type AccessValues } from "../UserAccessFields.js";
import type { CreateUserInput, CreateUserResult } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../../lib/api.js";
import { useAuthStore } from "../../stores/useAuthStore.js";
import { Field, inputClass } from "./SettingsParts.js";

export function NewUserModal({
  onClose,
  onCreated
}: {
  onClose: () => void;
  onCreated: (user: CreateUserResult) => void;
}): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"USER" | "ADMIN">("USER");
  const [forcePasswordChange, setForcePasswordChange] = useState(true);
  const [access, setAccess] = useState<AccessValues>({ isSuperAdmin: false, canUseFilament: true, canUseSizzle: false });
  // Freigaben setzt nur ein Super-Admin (der Server erzwingt das); alle anderen legen mit den Standardwerten an
  const canEditAccess = useAuthStore((state) => state.user?.isSuperAdmin === true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError(null);
    if (!username.trim() || !email.trim()) {
      setError(t("settings.userFieldsRequired"));
      return;
    }
    setSubmitting(true);
    try {
      const input: CreateUserInput = {
        username: username.trim(),
        email: email.trim(),
        role,
        forcePasswordChange,
        ...(canEditAccess ? { ...access, isSuperAdmin: access.isSuperAdmin && role === "ADMIN" } : {})
      };
      const created = await apiRequest<CreateUserResult>("/users", {
        method: "POST",
        body: JSON.stringify(input)
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("settings.userCreateFailed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="flex max-h-[90dvh] w-full max-w-[380px] flex-col gap-3 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 className="text-lg font-bold">{t("settings.newUser")}</h2>
        <Field label={t("auth.username")}>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t("settings.email")}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("settings.role")}>
          <select
            value={role}
            onChange={(e) => {
              const nextRole = e.target.value as "USER" | "ADMIN";
              setRole(nextRole);
              if (nextRole !== "ADMIN") {
                setAccess((current) => ({ ...current, isSuperAdmin: false }));
              }
            }}
            className={inputClass}
          >
            {sortAlphabetically(
              [
                { value: "USER", label: t("settings.roleUser") },
                { value: "ADMIN", label: t("settings.roleAdmin") }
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
        <label className="flex items-center gap-2 text-sm font-medium text-[var(--color-text-secondary)]">
          <input
            type="checkbox"
            checked={forcePasswordChange}
            onChange={(e) => setForcePasswordChange(e.target.checked)}
          />
          {t("settings.forcePasswordChange")}
        </label>
        {canEditAccess && <UserAccessFields role={role} values={access} onChange={setAccess} />}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={submitting}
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
