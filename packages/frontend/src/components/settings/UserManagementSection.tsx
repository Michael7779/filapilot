import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { EditUserModal } from "../EditUserModal.js";
import { userAccess } from "@filapilot/shared";
import type { CreateUserResult, UserPublic } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../../lib/api.js";
import { useAuthStore } from "../../stores/useAuthStore.js";
import { SectionCard } from "./SettingsParts.js";
import { NewUserModal } from "./NewUserModal.js";

// Kleine Marken, wer was sehen darf (Super-Admins sehen immer alles)
export function AccessBadges({ user }: { user: UserPublic }): React.JSX.Element {
  const { t } = useTranslation();
  const access = userAccess(user);
  const badge = (label: string, strong = false): React.JSX.Element => (
    <span
      key={label}
      className="rounded-full px-2 py-0.5 text-xs font-medium"
      style={strong ? { backgroundColor: "var(--color-accent-bg)", color: "var(--accent)" } : { backgroundColor: "var(--color-bg)", color: "var(--color-text-secondary)" }}
    >
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-1">
      {user.isSuperAdmin && badge(t("settings.superAdmin"), true)}
      {access.filament && badge(t("settings.accessFilamentShort"))}
      {access.sizzle && badge(t("settings.accessSizzleShort"))}
      {!access.filament && !access.sizzle && <span className="text-xs text-[var(--color-text-muted)]">{t("settings.accessNone")}</span>}
    </div>
  );
}

export function UserManagementSection(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [users, setUsers] = useState<UserPublic[] | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [newUserNotice, setNewUserNotice] = useState<CreateUserResult | null>(null);
  const [editing, setEditing] = useState<UserPublic | null>(null);
  const [info, setInfo] = useState<{ text: string; isError: boolean } | null>(null);
  const currentUser = useAuthStore((state) => state.user);

  const load = useCallback(async () => {
    const data = await apiRequest<UserPublic[]>("/users");
    setUsers(data);
  }, []);

  async function handleDelete(u: UserPublic): Promise<void> {
    if (!window.confirm(t("settings.confirmDeleteUser", { username: u.username }))) {
      return;
    }
    setInfo(null);
    try {
      await apiRequest(`/users/${u.id}`, { method: "DELETE" });
      setInfo({ text: t("settings.userDeleted", { username: u.username }), isError: false });
      await load();
    } catch (err) {
      setInfo({
        text: err instanceof ApiRequestError ? err.message : t("settings.saveFailed"),
        isError: true
      });
    }
  }

  async function handleResetPassword(u: UserPublic): Promise<void> {
    if (!window.confirm(t("settings.confirmResetPassword", { username: u.username }))) {
      return;
    }
    setInfo(null);
    setNewUserNotice(null);
    try {
      const result = await apiRequest<{ username: string; temporaryPassword?: string }>(
        `/users/${u.id}/reset-password`,
        { method: "POST" }
      );
      if (result.temporaryPassword) {
        setNewUserNotice({ ...u, temporaryPassword: result.temporaryPassword });
      } else {
        setInfo({ text: t("settings.passwordResetMailed", { username: u.username }), isError: false });
      }
      await load();
    } catch (err) {
      setInfo({
        text: err instanceof ApiRequestError ? err.message : t("settings.saveFailed"),
        isError: true
      });
    }
  }

  useEffect(() => {
    void load();
  }, [load]);

  function handleCreated(created: CreateUserResult): void {
    setModalOpen(false);
    setNewUserNotice(created);
    void load();
  }

  return (
    <SectionCard title={t("settings.userManagement")}>
      {newUserNotice?.temporaryPassword && (
        <div className="rounded-lg border border-[var(--color-warning)] bg-[var(--color-warning-bg)] p-3 text-sm">
          {t("settings.temporaryPasswordNotice", {
            username: newUserNotice.username,
            password: newUserNotice.temporaryPassword
          })}
        </div>
      )}
      {info && (
        <p
          className="text-sm"
          style={{ color: info.isError ? "var(--color-danger)" : "var(--color-success)" }}
        >
          {info.text}
        </p>
      )}
      {users === null ? (
        <p className="text-sm text-[var(--color-text-secondary)]">{t("common.loading")}</p>
      ) : (
        <div className="overflow-x-auto">
<table className="w-full min-w-[1080px] text-left text-sm">
          <thead>
            <tr className="text-xs text-[var(--color-text-muted)]">
              <th className="pb-2 font-medium">{t("auth.username")}</th>
              <th className="pb-2 font-medium">{t("settings.email")}</th>
              <th className="pb-2 font-medium">{t("settings.role")}</th>
              <th className="pb-2 font-medium">{t("settings.access")}</th>
              <th className="pb-2 font-medium">{t("settings.createdAt")}</th>
              <th className="pb-2 font-medium">{t("settings.lastLogin")}</th>
              <th className="pb-2 font-medium">{t("settings.lastActive")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-[var(--color-border)]">
                <td className="py-2">{u.username}</td>
                <td className="py-2 text-[var(--color-text-secondary)]">{u.email}</td>
                <td className="py-2 text-[var(--color-text-secondary)]">
                  {u.role === "ADMIN" ? t("settings.roleAdmin") : t("settings.roleUser")}
                  {u.mustChangePassword && (
                    <span className="ml-2 text-xs text-[var(--color-warning)]">
                      {t("settings.pendingPasswordChange")}
                    </span>
                  )}
                </td>
                <td className="py-2">
                  <AccessBadges user={u} />
                </td>
                <td className="py-2 text-[var(--color-text-secondary)]">
                  {new Date(u.createdAt).toLocaleDateString(i18n.language)}
                </td>
                <td className="py-2 text-[var(--color-text-secondary)]">
                  {u.lastLoginAt
                    ? new Date(u.lastLoginAt).toLocaleString(i18n.language, {
                        dateStyle: "short",
                        timeStyle: "short"
                      })
                    : t("settings.neverLoggedIn")}
                </td>
                <td className="py-2 text-[var(--color-text-secondary)]">
                  {u.lastActiveAt
                    ? new Date(u.lastActiveAt).toLocaleString(i18n.language, {
                        dateStyle: "short",
                        timeStyle: "short"
                      })
                    : "—"}
                </td>
                <td className="py-2">
                  <div className="flex justify-end gap-3 text-xs font-medium">
                    {(!u.isSuperAdmin || currentUser?.isSuperAdmin) && (
                      <button type="button" onClick={() => setEditing(u)} style={{ color: "var(--accent)" }}>
                        {t("common.edit")}
                      </button>
                    )}
                    {u.id !== currentUser?.id && (!u.isSuperAdmin || currentUser?.isSuperAdmin) && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleResetPassword(u)}
                          style={{ color: "var(--accent)" }}
                        >
                          {t("settings.resetPassword")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(u)}
                          className="text-[var(--color-danger)]"
                        >
                          {t("common.delete")}
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
</div>
      )}
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className="w-fit rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium"
      >
        {t("settings.newUser")}
      </button>
      {modalOpen && <NewUserModal onClose={() => setModalOpen(false)} onCreated={handleCreated} />}
      {editing && (
        <EditUserModal
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </SectionCard>
  );
}
