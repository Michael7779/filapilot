import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PeerConnectionView, PeerPersonView, UserPublic } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { apiRequest } from "../../lib/api.js";
import { useInventoryStore } from "../../stores/useInventoryStore.js";
import { Dialog } from "../Dialog.js";
import { SectionCard } from "../settings/SettingsParts.js";
import { GrantsDialog, UsersDialog } from "./GrantDialogs.js";
import { InviteDialog, JoinDialog } from "./PairDialogs.js";

const buttonClass = "rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-sm font-medium disabled:opacity-60";

type Open =
  | { kind: "invite" }
  | { kind: "join" }
  | { kind: "users"; connection: PeerConnectionView }
  | { kind: "grants"; connection: PeerConnectionView; person: PeerPersonView }
  | { kind: "remove"; connection: PeerConnectionView }
  | null;

interface CardProps {
  connection: PeerConnectionView;
  onOpen: (open: Open) => void;
  onToggle: () => void;
  busy: boolean;
}

function Status({ connection }: { connection: PeerConnectionView }): React.JSX.Element {
  const { t, i18n } = useTranslation();
  if (connection.pending) {
    return <span className="text-xs text-[var(--color-warning)]">{t("connections.pending")}</span>;
  }
  if (!connection.enabled) {
    return <span className="text-xs text-[var(--color-danger)]">{t("connections.paused")}</span>;
  }
  const seen = connection.lastSeenAt ? t("connections.lastSeen", { time: new Date(connection.lastSeenAt).toLocaleString(i18n.language) }) : t("connections.active");
  return <span className="text-xs text-[var(--color-text-muted)]">{seen}</span>;
}

function ConnectionCard({ connection, onOpen, onToggle, busy }: CardProps): React.JSX.Element {
  const { t } = useTranslation();
  const host = connection.direction === "HOST";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{connection.name}</p>
          <p className="text-xs text-[var(--color-text-muted)]">{host ? t("connections.directionHost") : t("connections.directionClient", { url: connection.baseUrl ?? "" })}</p>
        </div>
        <Status connection={connection} />
      </div>
      {host &&
        connection.persons
          .filter((person) => person.active)
          .map((person) => (
            <div key={person.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">
                {person.remoteName}
                <span className="ml-2 text-xs text-[var(--color-text-muted)]">{t("connections.sharedCount", { count: person.inventories.length })}</span>
              </span>
              <button type="button" className={buttonClass} onClick={() => onOpen({ kind: "grants", connection, person })}>
                {t("connections.grants")}
              </button>
            </div>
          ))}
      {host && !connection.pending && connection.persons.every((person) => !person.active) && (
        <p className="text-xs text-[var(--color-text-muted)]">{t("connections.noPersons")}</p>
      )}
      {!host && <p className="text-sm text-[var(--color-text-secondary)]">{t("connections.userCount", { count: connection.userIds.length })}</p>}
      <div className="flex flex-wrap gap-2">
        {!host && (
          <button type="button" className={buttonClass} onClick={() => onOpen({ kind: "users", connection })}>
            {t("connections.users")}
          </button>
        )}
        <button type="button" className={buttonClass} disabled={busy} onClick={onToggle}>
          {connection.enabled ? t("connections.pause") : t("connections.resume")}
        </button>
        <button type="button" className={`${buttonClass} text-[var(--color-danger)]`} onClick={() => onOpen({ kind: "remove", connection })}>
          {t("connections.remove")}
        </button>
      </div>
    </div>
  );
}

function RemoveDialog({ connection, onClose, onDone }: { connection: PeerConnectionView; onClose: () => void; onDone: () => void }): React.JSX.Element {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const remove = (): Promise<void> =>
    run(async () => {
      await apiRequest(`/connections/${connection.id}`, { method: "DELETE" });
      onDone();
      onClose();
    });
  return (
    <Dialog title={t("connections.removeTitle", { name: connection.name })} onClose={onClose} error={error} submit={{ label: t("connections.remove"), disabled: busy, onSubmit: () => void remove() }}>
      <p className="text-sm text-[var(--color-text-secondary)]">{connection.direction === "HOST" ? t("connections.removeHost") : t("connections.removeClient")}</p>
    </Dialog>
  );
}

// Verbindungen zu anderen FilaPilot-Installationen (nur Admins)
export function ConnectionsSettings(): React.JSX.Element {
  const { t } = useTranslation();
  const { busy, error, run } = useAction();
  const [connections, setConnections] = useState<PeerConnectionView[]>([]);
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [open, setOpen] = useState<Open>(null);
  const inventories = useInventoryStore((state) => state.ownInventories);
  const reloadSources = useInventoryStore((state) => state.load);

  const load = useCallback(async () => {
    setConnections(await apiRequest<PeerConnectionView[]>("/connections"));
    setUsers(await apiRequest<UserPublic[]>("/users"));
  }, []);

  useEffect(() => {
    void run(load);
    // einmal beim Oeffnen
  }, [load]);

  const changed = (): void => {
    void run(async () => {
      await load();
      // Der Lager-Umschalter zeigt neue oder entfernte Freigaben sofort
      await reloadSources();
    });
  };

  const toggle = (connection: PeerConnectionView): void => {
    void run(async () => {
      await apiRequest(`/connections/${connection.id}`, { method: "PATCH", body: JSON.stringify({ enabled: !connection.enabled }) });
      await load();
      await reloadSources();
    });
  };

  const close = (): void => setOpen(null);

  return (
    <SectionCard title={t("connections.title")}>
      <p className="text-sm text-[var(--color-text-secondary)]">{t("connections.intro")}</p>
      {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
      {connections.map((connection) => (
        <ConnectionCard key={connection.id} connection={connection} busy={busy} onOpen={setOpen} onToggle={() => toggle(connection)} />
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setOpen({ kind: "invite" })} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: "var(--accent)" }}>
          {t("connections.invite")}
        </button>
        <button type="button" onClick={() => setOpen({ kind: "join" })} className={buttonClass}>
          {t("connections.enterCode")}
        </button>
      </div>
      {open?.kind === "invite" && <InviteDialog onClose={close} onDone={changed} />}
      {open?.kind === "join" && <JoinDialog onClose={close} onDone={changed} />}
      {open?.kind === "users" && <UsersDialog connection={open.connection} users={users} onClose={close} onDone={changed} />}
      {open?.kind === "grants" && (
        <GrantsDialog connectionId={open.connection.id} person={open.person} inventories={inventories} users={users} onClose={close} onDone={changed} />
      )}
      {open?.kind === "remove" && <RemoveDialog connection={open.connection} onClose={close} onDone={changed} />}
    </SectionCard>
  );
}
