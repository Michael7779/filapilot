import { Suspense, useEffect } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  type Location
} from "react-router-dom";
import { ChangelogButton } from "./components/ChangelogButton.js";
import { InventorySwitcher } from "./components/InventorySwitcher.js";
import { NoInventory } from "./components/NoInventory.js";
import { useTranslation } from "react-i18next";
import type { UserPublic } from "@filapilot/shared";
import { Sidebar } from "./components/Sidebar.js";
import { BottomNav } from "./components/BottomNav.js";
import { UpdateBanner } from "./components/UpdateBanner.js";
import { InstalledAppTopStrip } from "./components/InstalledAppTopStrip.js";
import { LoginPage } from "./pages/LoginPage.js";
import { lazyPage } from "./lib/lazyPage.js";
import { useAccess } from "./hooks/useAccess.js";
import { homePath } from "./lib/navItems.js";
import { apiRequest } from "./lib/api.js";
import { useAuthStore } from "./stores/useAuthStore.js";
import { useThemeStore } from "./stores/useThemeStore.js";
import { useInventoryStore } from "./stores/useInventoryStore.js";

const DashboardPage = lazyPage(() => import("./pages/DashboardPage.js"), "DashboardPage");
const SetupPage = lazyPage(() => import("./pages/SetupPage.js"), "SetupPage");
const ChangePasswordPage = lazyPage(
  () => import("./pages/ChangePasswordPage.js"),
  "ChangePasswordPage"
);
const ForgotPasswordPage = lazyPage(
  () => import("./pages/ForgotPasswordPage.js"),
  "ForgotPasswordPage"
);
const ResetPasswordPage = lazyPage(
  () => import("./pages/ResetPasswordPage.js"),
  "ResetPasswordPage"
);
const SpoolsPage = lazyPage(() => import("./pages/SpoolsPage.js"), "SpoolsPage");
const SettingsPage = lazyPage(() => import("./pages/SettingsPage.js"), "SettingsPage");
const PrintersPage = lazyPage(() => import("./pages/PrintersPage.js"), "PrintersPage");
const StatsPage = lazyPage(() => import("./pages/StatsPage.js"), "StatsPage");
const WishlistPage = lazyPage(() => import("./pages/WishlistPage.js"), "WishlistPage");
const ComparePage = lazyPage(() => import("./pages/ComparePage.js"), "ComparePage");
const SizzlePage = lazyPage(() => import("./pages/SizzlePage.js"), "SizzlePage");

const TITLE_BY_PATH: Record<string, string> = {
  "/": "nav.dashboard",
  "/spools": "nav.spools",
  "/printers": "nav.printers",
  "/stats": "nav.stats",
  "/vergleich": "nav.compare",
  "/wunschliste": "nav.wunschliste",
  "/sizzle": "nav.sizzle",
  "/settings": "nav.settings"
};

function Loading(): React.JSX.Element {
  const { t } = useTranslation();
  return <div>{t("common.loading")}</div>;
}

function TopBar(): React.JSX.Element {
  const { t } = useTranslation();
  const location: Location = useLocation();
  const access = useAccess();
  const path = location.pathname.startsWith("/settings") ? "/settings" : location.pathname;
  const titleKey = TITLE_BY_PATH[path] ?? "nav.dashboard";
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--color-border)] px-4 pt-[env(safe-area-inset-top)] md:h-[68px] md:px-7">
      <div className="flex min-w-0 items-center gap-3">
        <h1 className="text-[17px] font-bold md:text-[19px]">{t(titleKey)}</h1>
        {access.filament && path !== "/sizzle" && (
          <div className="min-w-0 md:hidden">
            <InventorySwitcher variant="header" />
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden text-xs text-[var(--color-text-muted)] md:inline">
          v{__APP_VERSION__}
        </span>
        <ChangelogButton />
      </div>
    </header>
  );
}

function AppContent(): React.JSX.Element {
  const { t } = useTranslation();
  const location: Location = useLocation();
  const loaded = useInventoryStore((state) => state.loaded);
  const hasInventories = useInventoryStore((state) => state.inventories.length > 0);
  const remoteId = useInventoryStore((state) => state.remote?.connectionId ?? null);
  const access = useAccess();

  // Die Lager gibt es nur mit Freigabe der Filamentverwaltung; ohne sie wird nichts geladen und nicht darauf gewartet.
  if (access.filament && !loaded) {
    return <div>{t("common.loading")}</div>;
  }
  // Ohne Lager gibt es nichts zu zeigen - ausser den Einstellungen (dort laesst sich eines anlegen) und der Sizzle-Wunschliste.
  if (
    access.filament &&
    !hasInventories &&
    !location.pathname.startsWith("/settings") &&
    !location.pathname.startsWith("/sizzle")
  ) {
    return <NoInventory />;
  }
  // Nicht freigegebene Bereiche gibt es hier gar nicht (der Server verweigert sie ohnehin) - wer dort landet, kommt auf die Startseite.
  // Der Schluessel: beim Wechsel zu einer anderen Installation werden die Seiten neu aufgebaut (keine Stammdaten von der falschen).
  return (
    <Routes key={remoteId ?? "local"}>
      {access.filament && <Route path="/" element={<DashboardPage />} />}
      {access.filament && <Route path="/spools" element={<SpoolsPage />} />}
      {access.filament && <Route path="/printers" element={<PrintersPage />} />}
      {access.filament && <Route path="/stats" element={<StatsPage />} />}
      {access.filament && <Route path="/vergleich" element={<ComparePage />} />}
      {access.filament && <Route path="/wunschliste" element={<WishlistPage />} />}
      {access.sizzle && <Route path="/sizzle" element={<SizzlePage />} />}
      <Route path="/settings/:tab?" element={<SettingsPage />} />
      <Route path="*" element={<Navigate to={homePath(access)} replace />} />
    </Routes>
  );
}

function AppShell(): React.JSX.Element {
  const load = useInventoryStore((state) => state.load);
  const loadSources = useInventoryStore((state) => state.loadSources);
  const filamentAccess = useAccess().filament;

  useEffect(() => {
    (filamentAccess ? load() : loadSources()).catch(() => undefined);
  }, [load, loadSources, filamentAccess]);

  return (
    <div className="flex h-dvh bg-[var(--color-bg)] text-[var(--color-text-primary)]">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="min-w-0 flex-1 overflow-auto p-4 pb-24 md:p-7 md:pb-7">
          <Suspense fallback={<Loading />}>
            <AppContent />
          </Suspense>
        </main>
      </div>
      <BottomNav />
    </div>
  );
}

function RequireAuth({ children }: { children: React.JSX.Element }): React.JSX.Element {
  const { t } = useTranslation();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);
  const location: Location = useLocation();

  if (status === "loading") {
    return <div className="flex h-dvh items-center justify-center">{t("common.loading")}</div>;
  }
  if (status === "anonymous") {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (user?.mustChangePassword && location.pathname !== "/passwort-aendern") {
    return <Navigate to="/passwort-aendern" replace />;
  }
  return children;
}

function AuthBootstrap({ children }: { children: React.JSX.Element }): React.JSX.Element {
  const setUser = useAuthStore((state) => state.setUser);
  const setStatus = useAuthStore((state) => state.setStatus);
  const setAccentColor = useThemeStore((state) => state.setAccentColor);

  useEffect(() => {
    apiRequest<UserPublic>("/users/me")
      .then((me) => {
        setUser(me);
        setStatus("authenticated");
        setAccentColor(me.themeAccentColor);
      })
      .catch(() => {
        setStatus("anonymous");
      });
  }, [setAccentColor, setStatus, setUser]);

  return children;
}

export default function App(): React.JSX.Element {
  return (
    <BrowserRouter>
      <InstalledAppTopStrip />
      <UpdateBanner />
      <AuthBootstrap>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/einrichtung" element={<SetupPage />} />
            <Route path="/passwort-vergessen" element={<ForgotPasswordPage />} />
            <Route path="/passwort-zuruecksetzen" element={<ResetPasswordPage />} />
            <Route
              path="/passwort-aendern"
              element={
                <RequireAuth>
                  <ChangePasswordPage />
                </RequireAuth>
              }
            />
            <Route
              path="/*"
              element={
                <RequireAuth>
                  <AppShell />
                </RequireAuth>
              }
            />
          </Routes>
        </Suspense>
      </AuthBootstrap>
    </BrowserRouter>
  );
}
