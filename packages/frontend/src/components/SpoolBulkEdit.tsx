import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SpoolBulkEditModal, type SpoolBulkEditModalProps } from "./SpoolBulkEditModal.js";

// Knopf "Mehrere aendern" auf der Spulen-Seite samt Fenster.
export function SpoolBulkEdit(props: Omit<SpoolBulkEditModalProps, "onClose">): React.JSX.Element {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium">
        {t("massEdit.open")}
      </button>
      {open && <SpoolBulkEditModal {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
