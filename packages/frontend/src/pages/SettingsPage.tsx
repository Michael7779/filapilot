import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useParams } from "react-router-dom";
import { CatalogSection } from "../components/CatalogSettings.js";
import { CustomFieldSettings } from "../components/CustomFieldSettings.js";
import { DefaultManufacturerSetting } from "../components/DefaultManufacturerSetting.js";
import { BackupManager } from "../components/BackupManager.js";
import { AuditLogView } from "../components/AuditLogView.js";
import { InventorySettings } from "../components/InventorySettings.js";
import { MaterialProfileSettings } from "../components/MaterialProfileSettings.js";
import { ConnectionsSettings } from "../components/connections/ConnectionsSettings.js";
import { TransferSettings } from "../components/connections/TransferSettings.js";
import { useAccess } from "../hooks/useAccess.js";
import type { Settings } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { OwnAccountSection } from "../components/settings/OwnAccountSection.js";
import { GeneralSettingsSection } from "../components/settings/GeneralSettingsSection.js";
import { SmtpSettingsSection } from "../components/settings/SmtpSettingsSection.js";
import { UserManagementSection } from "../components/settings/UserManagementSection.js";

type SettingsTab = "konto" | "lager" | "verbindungen" | "benutzer" | "filamente" | "system" | "protokoll";

// area: Lager und Filament-Stammdaten gibt es nur mit Freigabe der Filamentverwaltung
const TABS: { key: SettingsTab; labelKey: string; adminOnly: boolean; area: "filament" | null }[] = [
  { key: "konto", labelKey: "settings.tabAccount", adminOnly: false, area: null },
  { key: "lager", labelKey: "settings.tabInventories", adminOnly: false, area: "filament" },
  // Umziehen koennen alle mit eigenen Lagern, Verbindungen verwalten nur Admins
  { key: "verbindungen", labelKey: "settings.tabConnections", adminOnly: false, area: "filament" },
  { key: "benutzer", labelKey: "settings.tabUsers", adminOnly: true, area: null },
  { key: "filamente", labelKey: "settings.tabFilaments", adminOnly: true, area: "filament" },
  { key: "system", labelKey: "settings.tabSystem", adminOnly: true, area: null },
  { key: "protokoll", labelKey: "settings.tabAudit", adminOnly: true, area: null }
];

export function SettingsPage(): React.JSX.Element {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const { tab } = useParams();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const isAdmin = user?.role === "ADMIN";
  const access = useAccess();

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    apiRequest<Settings>("/settings")
      .then(setSettings)
      .catch((err: unknown) => {
        setLoadError(err instanceof ApiRequestError ? err.message : t("settings.saveFailed"));
      });
  }, [isAdmin, t]);

  const visibleTabs = TABS.filter((entry) => (isAdmin || !entry.adminOnly) && (entry.area === null || access[entry.area]));
  const active = visibleTabs.find((entry) => entry.key === tab);
  if (!active) {
    return <Navigate to="/settings/konto" replace />;
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">{t("nav.settings")}</h2>
      {visibleTabs.length > 1 && (
        <nav className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--color-border)]">
          {visibleTabs.map((entry) => {
            const isActive = entry.key === active.key;
            return (
              <Link
                key={entry.key}
                to={`/settings/${entry.key}`}
                aria-current={isActive ? "page" : undefined}
                className="-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-medium"
                style={
                  isActive
                    ? { color: "var(--accent)", borderColor: "var(--accent)" }
                    : { color: "var(--color-text-secondary)", borderColor: "transparent" }
                }
              >
                {t(entry.labelKey)}
              </Link>
            );
          })}
        </nav>
      )}
      {active.key === "konto" && <OwnAccountSection />}
      {active.key === "lager" && <InventorySettings />}
      {active.key === "verbindungen" && (
        <div className="flex flex-col gap-4">
          {isAdmin && <ConnectionsSettings />}
          <TransferSettings />
        </div>
      )}
      {active.key === "benutzer" && <UserManagementSection />}
      {active.key === "filamente" && (
        <div className="flex flex-col gap-4">
          {settings && <DefaultManufacturerSetting settings={settings} onSaved={setSettings} />}
          <CatalogSection />
          <MaterialProfileSettings />
          <CustomFieldSettings />
        </div>
      )}
      {active.key === "protokoll" && <AuditLogView />}
      {active.key === "system" && (
        <>
          {loadError && <p className="text-sm text-[var(--color-danger)]">{loadError}</p>}
          {settings && <GeneralSettingsSection settings={settings} onSaved={setSettings} />}
          {settings && user?.isSuperAdmin && <SmtpSettingsSection settings={settings} />}
          <BackupManager />
        </>
      )}
    </div>
  );
}
