import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RestockNotifySetting } from "../RestockNotifySetting.js";
import { useLogout } from "../../hooks/useLogout.js";
import type { UserPublic } from "@filapilot/shared";
import { apiRequest } from "../../lib/api.js";
import { useAuthStore } from "../../stores/useAuthStore.js";
import { useThemeStore, DEFAULT_ACCENT } from "../../stores/useThemeStore.js";
import { SectionCard, Field } from "./SettingsParts.js";

export const ACCENT_PRESETS = ["#2F6FED", "#D85A30", "#639922", "#7F56D9", "#0F6E56", "#B3261E"];

export function OwnAccountSection(): React.JSX.Element {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const accentColor = useThemeStore((state) => state.accentColor);
  const setAccentColor = useThemeStore((state) => state.setAccentColor);
  const resetAccent = useThemeStore((state) => state.resetToDefault);
  const [saving, setSaving] = useState(false);
  const logout = useLogout();

  async function applyRestockNotify(enabled: boolean): Promise<void> {
    setSaving(true);
    try {
      setUser(
        await apiRequest<UserPublic>("/users/me/preferences", {
          method: "PATCH",
          body: JSON.stringify({ notifyWishlistRestock: enabled })
        })
      );
    } finally {
      setSaving(false);
    }
  }

  async function applyColor(hex: string | null): Promise<void> {
    setSaving(true);
    try {
      const updated = await apiRequest<UserPublic>("/users/me/theme", {
        method: "PATCH",
        body: JSON.stringify({ themeAccentColor: hex })
      });
      setUser(updated);
      if (hex) {
        setAccentColor(hex);
      } else {
        resetAccent();
      }
    } finally {
      setSaving(false);
    }
  }

  if (!user) {
    return <></>;
  }

  return (
    <SectionCard title={t("settings.myAccount")}>
      <div className="text-sm">
        <span className="font-semibold">{user.username}</span>{" "}
        <span className="text-[var(--color-text-muted)]">({user.email})</span>
      </div>
      <Field label={t("settings.accentColor")}>
        <div className="flex flex-wrap items-center gap-2">
          {ACCENT_PRESETS.map((hex) => (
            <button
              key={hex}
              type="button"
              disabled={saving}
              onClick={() => void applyColor(hex)}
              className="h-7 w-7 rounded-full border"
              style={{
                backgroundColor: hex,
                borderColor: accentColor.toLowerCase() === hex.toLowerCase() ? "#000" : "transparent",
                borderWidth: 2
              }}
              aria-label={hex}
            />
          ))}
          <input
            type="color"
            aria-label={t("settings.accentColor")}
            value={accentColor}
            onChange={(event) => void applyColor(event.target.value)}
            disabled={saving}
            className="h-7 w-7 cursor-pointer rounded-full border-0 bg-transparent p-0"
          />
          <button
            type="button"
            disabled={saving || accentColor.toLowerCase() === DEFAULT_ACCENT.toLowerCase()}
            onClick={() => void applyColor(null)}
            className="text-xs font-medium text-[var(--color-text-secondary)] underline disabled:opacity-50"
          >
            {t("settings.resetColor")}
          </button>
        </div>
      </Field>
      <RestockNotifySetting enabled={user.notifyWishlistRestock} saving={saving} onChange={(value) => void applyRestockNotify(value)} />
      <a href="/passwort-aendern" className="w-fit text-xs font-medium" style={{ color: "var(--accent)" }}>
        {t("settings.changePassword")}
      </a>
      <button
        type="button"
        onClick={() => void logout()}
        className="w-fit rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium md:hidden"
      >
        {t("common.logout")}
      </button>
    </SectionCard>
  );
}
