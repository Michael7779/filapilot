import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SpoolCleanupModal } from "./SpoolCleanupModal.js";

// Knopf "Bestand aufraeumen" auf der Spulen-Seite samt Fenster.
export function SpoolCleanup({ inventoryId, onChanged }: { inventoryId: string; onChanged: () => void }): React.JSX.Element {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
        {t("cleanup.open")}
      </button>
      {open && <SpoolCleanupModal inventoryId={inventoryId} onClose={() => setOpen(false)} onChanged={onChanged} />}
    </>
  );
}
