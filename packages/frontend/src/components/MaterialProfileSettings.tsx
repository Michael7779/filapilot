import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_MATERIAL_PROFILES, typesWithoutProfile, type Material, type MaterialProfileEntry } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { useAuthStore } from "../stores/useAuthStore.js";
import { useMaterialProfileStore } from "../stores/useMaterialProfileStore.js";
import { MaterialProfileModal } from "./MaterialProfileModal.js";

// Einstellungen -> Filamente: die Eigenschaften der Materialarten (Vergleichstabelle) ansehen, anpassen, auf den Standard zuruecksetzen
// und fuer weitere Materialarten anlegen. Nur fuer Admins; der Server prueft es ohnehin bei jeder Aenderung.
export function MaterialProfileSettings(): React.JSX.Element {
  const { t } = useTranslation();
  const isAdmin = useAuthStore((state) => state.user?.role === "ADMIN");
  const [entries, setEntries] = useState<MaterialProfileEntry[] | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState<MaterialProfileEntry | null>(null);
  const [adding, setAdding] = useState(false);
  const shareProfiles = useMaterialProfileStore((state) => state.set);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    apiRequest<MaterialProfileEntry[]>("/material-profiles")
      .then(setEntries)
      .catch((err: unknown) => setMessage(err instanceof ApiRequestError ? err.message : t("profiles.loadFailed")));
    apiRequest<Material[]>("/materials")
      .then(setMaterials)
      .catch(() => setMaterials([]));
  }, [isAdmin, t]);

  if (!isAdmin) {
    return <></>;
  }

  async function reset(entry: MaterialProfileEntry): Promise<void> {
    if (!window.confirm(t(entry.builtIn ? "profiles.confirmReset" : "profiles.confirmRemove", { type: entry.type }))) {
      return;
    }
    setMessage(null);
    try {
      saved(await apiRequest<MaterialProfileEntry[]>(`/material-profiles/${encodeURIComponent(entry.type)}`, { method: "DELETE" }));
    } catch (err) {
      setMessage(err instanceof ApiRequestError ? err.message : t("profiles.saveFailed"));
    }
  }

  function saved(next: MaterialProfileEntry[]): void {
    setEntries(next);
    shareProfiles(next);
    setEditing(null);
    setAdding(false);
  }

  const choices = entries ? typesWithoutProfile(materials.map((material) => material.name), entries) : [];
  const template = DEFAULT_MATERIAL_PROFILES[0];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">{t("profiles.title")}</h3>
          <p className="text-xs text-[var(--color-text-secondary)]">{t("profiles.hint")}</p>
        </div>
        <button
          type="button"
          disabled={!entries || choices.length === 0 || !template}
          title={choices.length === 0 ? t("profiles.noMoreTypes") : undefined}
          onClick={() => setAdding(true)}
          className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
          style={{ backgroundColor: "var(--accent)" }}
        >
          {t("profiles.add")}
        </button>
      </div>
      {message && <p className="text-sm text-[var(--color-danger)]">{message}</p>}
      {!entries ? (
        !message && <p className="text-sm">{t("common.loading")}</p>
      ) : (
        <table className="w-full text-left text-sm">
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.type} className="border-t border-[var(--color-border)] first:border-t-0">
                <td className="w-full py-2">
                  {entry.type}
                  {entry.customized && <span className="ml-2 rounded-full bg-[var(--color-accent-bg)] px-2 py-0.5 text-xs font-medium text-[var(--color-accent)]">{t("profiles.custom")}</span>}
                </td>
                <td className="py-2">
                  <div className="flex justify-end gap-3 whitespace-nowrap text-xs font-medium">
                    <button type="button" onClick={() => setEditing(entry)} style={{ color: "var(--accent)" }}>
                      {t("common.edit")}
                    </button>
                    {entry.customized && (
                      <button type="button" onClick={() => void reset(entry)} className="text-[var(--color-danger)]">
                        {entry.builtIn ? t("profiles.reset") : t("profiles.remove")}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && <MaterialProfileModal entry={editing} typeChoices={null} onClose={() => setEditing(null)} onSaved={saved} />}
      {adding && template && choices.length > 0 && (
        <MaterialProfileModal entry={{ ...template, builtIn: false, customized: false }} typeChoices={choices} onClose={() => setAdding(false)} onSaved={saved} />
      )}
    </div>
  );
}
