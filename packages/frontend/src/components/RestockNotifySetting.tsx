import { useTranslation } from "react-i18next";

interface RestockNotifySettingProps {
  enabled: boolean;
  saving: boolean;
  onChange: (enabled: boolean) => void;
}

// Eigene Einstellung: E-Mail, wenn ein ausverkaufter Wunsch von mir im Bambu-Shop wieder lieferbar ist
export function RestockNotifySetting({ enabled, saving, onChange }: RestockNotifySettingProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5"
        checked={enabled}
        disabled={saving}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="font-medium">{t("settings.restockNotify")}</span>
        <span className="block text-xs text-[var(--color-text-muted)]">{t("settings.restockNotifyHint")}</span>
      </span>
    </label>
  );
}
