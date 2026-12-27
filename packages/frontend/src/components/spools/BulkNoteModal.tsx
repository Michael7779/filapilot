import { useState } from "react";
import { useTranslation } from "react-i18next";
import { bulkNoteChangeSchema, countNotesTooLong, MAX_NOTE_LENGTH, plannedBulkChanges, type BulkNoteChange, type SpoolWithRelations } from "@filapilot/shared";
import { BulkDialog } from "./BulkDialog.js";

interface BulkNoteModalProps {
  inventoryId: string;
  spools: readonly SpoolWithRelations[];
  onClose: () => void;
  onSaved: (updated: number) => void;
}

const MODES = ["append", "replace", "remove"] as const;

export function BulkNoteModal({ inventoryId, spools, onClose, onSaved }: BulkNoteModalProps): React.JSX.Element {
  const { t } = useTranslation();
  const [mode, setMode] = useState<BulkNoteChange["mode"]>("append");
  const [text, setText] = useState("");
  const parsed = bulkNoteChangeSchema.safeParse({ mode, text });
  const note = parsed.success ? parsed.data : null;
  const tooLong = note ? countNotesTooLong(spools, note) : 0;
  const changes = note && tooLong === 0 ? { note } : null;
  const affected = changes ? spools.filter((spool) => Object.keys(plannedBulkChanges(spool, changes, false)).length > 0).length : 0;
  return (
    <BulkDialog
      title={t("spools.select.noteTitle", { count: spools.length })}
      inventoryId={inventoryId}
      spoolIds={spools.map((spool) => spool.id)}
      changes={changes}
      overwrite={false}
      affected={affected}
      onClose={onClose}
      onSaved={onSaved}
    >
      <div className="flex flex-col gap-1 text-sm">
        {MODES.map((entry) => (
          <label key={entry} className="flex items-center gap-2">
            <input type="radio" name="bulk-note-mode" checked={mode === entry} onChange={() => setMode(entry)} />
            {t(`spools.select.noteMode.${entry}`)}
          </label>
        ))}
      </div>
      {mode !== "remove" && (
        <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
          {t("spools.note")}
          <textarea
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={3}
            maxLength={MAX_NOTE_LENGTH}
            className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]"
          />
        </label>
      )}
      {tooLong > 0 && <p className="text-sm text-[var(--color-danger)]">{t("spools.select.noteTooLong", { count: tooLong })}</p>}
    </BulkDialog>
  );
}
