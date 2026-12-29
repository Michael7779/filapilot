import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Inventory, PeerConnectionView, PeerGrantsInput, PeerInventoryRole, PeerPersonView, UserPublic } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { apiRequest } from "../../lib/api.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { Dialog } from "../Dialog.js";
import { Field, inputClass } from "../settings/SettingsParts.js";

type Flag = "printers" | "camera" | "light" | "filamentOrder" | "filamentOrderManage" | "sizzleOrder";

// requires: ohne diese Freigabe ergibt die andere keinen Sinn (der Server prueft dasselbe)
const FLAGS: { key: Flag; requires?: Flag }[] = [
  { key: "printers" },
  { key: "camera", requires: "printers" },
  { key: "light", requires: "printers" },
  { key: "filamentOrder" },
  { key: "filamentOrderManage", requires: "filamentOrder" },
  { key: "sizzleOrder" }
];

function initialGrants(person: PeerPersonView): PeerGrantsInput {
  const { inventories, printers, camera, light, filamentOrder, filamentOrderManage, sizzleOrder, accountUserId } = person;
  return { inventories, printers, camera, light, filamentOrder, filamentOrderManage, sizzleOrder, accountUserId };
}

interface GrantsDialogProps {
  connectionId: string;
  person: PeerPersonView;
  inventories: Inventory[];
  users: UserPublic[];
  onClose: () => void;
  onDone: () => void;
}

// Was eine Person der anderen Installation hier sehen und tun darf
export function GrantsDialog({ connectionId, person, inventories, users, onClose, onDone }: GrantsDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const [grants, setGrants] = useState<PeerGrantsInput>(() => initialGrants(person));

  const roleOf = (inventoryId: string): string => grants.inventories.find((entry) => entry.inventoryId === inventoryId)?.role ?? "";

  const setRole = (inventoryId: string, role: string): void => {
    const others = grants.inventories.filter((entry) => entry.inventoryId !== inventoryId);
    setGrants({ ...grants, inventories: role ? [...others, { inventoryId, role: role as PeerInventoryRole }] : others });
  };

  const setFlag = (key: Flag, value: boolean): void => {
    const next = { ...grants, [key]: value };
    if (!value) {
      for (const flag of FLAGS.filter((entry) => entry.requires === key)) {
        next[flag.key] = false;
      }
    }
    setGrants(next);
  };

  const save = (): Promise<void> =>
    run(async () => {
      await apiRequest(`/connections/${connectionId}/persons/${person.id}`, { method: "PUT", body: JSON.stringify(grants) });
      onDone();
      onClose();
    });

  return (
    <Dialog title={t("connections.grantsTitle", { name: person.remoteName })} onClose={onClose} error={error} submit={{ label: t("common.save"), disabled: busy, onSubmit: () => void save() }} wide>
      <h3 className="text-sm font-bold">{t("connections.inventories")}</h3>
      {sortAlphabetically(inventories, (inventory) => inventory.name, i18n.language).map((inventory) => (
        <label key={inventory.id} className="flex items-center justify-between gap-3 text-sm">
          <span className="min-w-0 truncate">{inventory.name}</span>
          <select value={roleOf(inventory.id)} onChange={(event) => setRole(inventory.id, event.target.value)} className="rounded-lg border border-[var(--color-border)] px-2 py-1.5">
            <option value="">{t("connections.roleNone")}</option>
            <option value="EDITOR">{t("connections.roleEditor")}</option>
            <option value="VIEWER">{t("connections.roleViewer")}</option>
          </select>
        </label>
      ))}
      <h3 className="mt-1 text-sm font-bold">{t("connections.more")}</h3>
      {FLAGS.map((flag) => (
        <label key={flag.key} className={`flex items-start gap-2 text-sm ${flag.requires ? "pl-6" : ""}`}>
          <input
            type="checkbox"
            className="mt-0.5"
            checked={grants[flag.key]}
            disabled={flag.requires !== undefined && !grants[flag.requires]}
            onChange={(event) => setFlag(flag.key, event.target.checked)}
          />
          {t(`connections.flag.${flag.key}`)}
        </label>
      ))}
      <Field label={t("connections.account")}>
        <select value={grants.accountUserId ?? ""} onChange={(event) => setGrants({ ...grants, accountUserId: event.target.value || null })} className={inputClass}>
          <option value="">{t("connections.accountNone")}</option>
          {sortAlphabetically(users, (user) => user.username, i18n.language).map((user) => (
            <option key={user.id} value={user.id}>
              {user.username}
            </option>
          ))}
        </select>
      </Field>
      <p className="text-xs text-[var(--color-text-muted)]">{t("connections.trustHint")}</p>
    </Dialog>
  );
}

interface UsersDialogProps {
  connection: PeerConnectionView;
  users: UserPublic[];
  onClose: () => void;
  onDone: () => void;
}

// Welche eigenen Konten die Verbindung benutzen duerfen
export function UsersDialog({ connection, users, onClose, onDone }: UsersDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(connection.userIds));

  const toggle = (id: string, checked: boolean): void => {
    const next = new Set(selected);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setSelected(next);
  };

  const save = (): Promise<void> =>
    run(async () => {
      await apiRequest(`/connections/${connection.id}/users`, { method: "PUT", body: JSON.stringify({ userIds: [...selected] }) });
      onDone();
      onClose();
    });

  return (
    <Dialog title={t("connections.usersTitle", { name: connection.name })} onClose={onClose} error={error} submit={{ label: t("common.save"), disabled: busy, onSubmit: () => void save() }}>
      <p className="text-sm text-[var(--color-text-secondary)]">{t("connections.usersHint")}</p>
      {sortAlphabetically(users, (user) => user.username, i18n.language).map((user) => (
        <label key={user.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={selected.has(user.id)} onChange={(event) => toggle(user.id, event.target.checked)} />
          {user.username}
        </label>
      ))}
    </Dialog>
  );
}
