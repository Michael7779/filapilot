import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PeerConnectionView } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { apiRequest } from "../../lib/api.js";
import { Dialog } from "../Dialog.js";
import { Field, inputClass } from "../settings/SettingsParts.js";

interface Invite {
  code: string;
  expiresAt: string;
  connection: PeerConnectionView;
}

// Gastgeber: Einladungscode fuer eine andere Installation erzeugen
export function InviteDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const [name, setName] = useState("");
  const [publicUrl, setPublicUrl] = useState(window.location.origin);
  const [invite, setInvite] = useState<Invite | null>(null);
  const [copied, setCopied] = useState(false);

  const create = (): Promise<void> =>
    run(async () => {
      setInvite(await apiRequest<Invite>("/connections/invites", { method: "POST", body: JSON.stringify({ name, publicUrl }) }));
      onDone();
    });

  const copy = (code: string): void => {
    navigator.clipboard
      .writeText(code)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  if (invite) {
    return (
      <Dialog title={t("connections.inviteTitle")} onClose={onClose}>
        <p className="text-sm text-[var(--color-text-secondary)]">
          {t("connections.inviteCodeHint", { time: new Date(invite.expiresAt).toLocaleString(i18n.language) })}
        </p>
        <textarea readOnly value={invite.code} rows={4} aria-label={t("connections.code")} className={`${inputClass} font-mono text-xs break-all`} onFocus={(event) => event.target.select()} />
        <button type="button" onClick={() => copy(invite.code)} className="self-start text-sm font-medium text-[var(--accent)]">
          {copied ? t("connections.copied") : t("connections.copy")}
        </button>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={t("connections.inviteTitle")}
      onClose={onClose}
      error={error}
      submit={{ label: t("connections.createCode"), disabled: busy || !name.trim() || !publicUrl.trim(), onSubmit: () => void create() }}
    >
      <p className="text-sm text-[var(--color-text-secondary)]">{t("connections.inviteIntro")}</p>
      <Field label={t("connections.otherName")}>
        <input type="text" value={name} maxLength={60} onChange={(event) => setName(event.target.value)} className={inputClass} />
      </Field>
      <Field label={t("connections.publicUrl")}>
        <input type="url" value={publicUrl} onChange={(event) => setPublicUrl(event.target.value)} className={inputClass} />
      </Field>
      <p className="text-xs text-[var(--color-text-muted)]">{t("connections.publicUrlHint")}</p>
    </Dialog>
  );
}

// Mitnutzer: den Code einer anderen Installation einloesen
export function JoinDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }): React.JSX.Element {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const join = (): Promise<void> =>
    run(async () => {
      await apiRequest("/connections/join", { method: "POST", body: JSON.stringify({ code: code.trim(), name }) });
      onDone();
      onClose();
    });

  return (
    <Dialog
      title={t("connections.joinTitle")}
      onClose={onClose}
      error={error}
      submit={{ label: t("connections.join"), disabled: busy || !name.trim() || code.trim().length < 10, onSubmit: () => void join() }}
    >
      <Field label={t("connections.code")}>
        <textarea value={code} rows={4} onChange={(event) => setCode(event.target.value)} className={`${inputClass} font-mono text-xs break-all`} />
      </Field>
      <Field label={t("connections.hostName")}>
        <input type="text" value={name} maxLength={60} onChange={(event) => setName(event.target.value)} className={inputClass} />
      </Field>
    </Dialog>
  );
}
