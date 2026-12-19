import { useTranslation } from "react-i18next";
import { localizeChangelog } from "@filapilot/shared";
import { ChangelogModal } from "./ChangelogModal.js";

// Der vollstaendige Aenderungsverlauf steckt nur in dieser nachgeladenen Teil-Datei (er ist gross und wird selten gebraucht).
export function ChangelogDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { i18n } = useTranslation();
  return <ChangelogModal entries={localizeChangelog(__CHANGELOG__, __CHANGELOG_EN__, i18n.language)} onClose={onClose} />;
}
