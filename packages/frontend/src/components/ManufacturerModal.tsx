import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Manufacturer } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { CatalogModalForm } from "./CatalogModalForm.js";

const INPUT_CLASS = "rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";
const LABEL_CLASS = "flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]";

interface ManufacturerModalProps {
  initial: Manufacturer | null;
  // false, wenn kein Lager das Leergewicht verwendet; ein gespeicherter Wert bleibt dann stehen
  showTare: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function ManufacturerModal({ initial, showTare, onClose, onSaved }: ManufacturerModalProps): React.JSX.Element {
  const { t } = useTranslation();
  const [name, setName] = useState(initial?.name ?? "");
  const [tare, setTare] = useState(String(initial?.defaultTareWeightG ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function save(): Promise<void> {
    if (!name.trim()) {
      setError(t("catalog.nameRequired"));
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(initial ? `/manufacturers/${initial.id}` : "/manufacturers", {
        method: initial ? "PATCH" : "POST",
        body: JSON.stringify({ name: name.trim(), ...(showTare ? { defaultTareWeightG: tare.trim() ? Number(tare) : null } : {}) })
      });
      onSaved();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("settings.saveFailed"));
      setSubmitting(false);
    }
  }

  return (
    <CatalogModalForm
      title={initial ? t("catalog.editManufacturer") : t("catalog.newManufacturer")}
      error={error}
      submitting={submitting}
      onClose={onClose}
      onSubmit={() => void save()}
    >
      <label className={LABEL_CLASS}>
        {t("catalog.name")}
        <input type="text" value={name} onChange={(event) => setName(event.target.value)} className={INPUT_CLASS} />
      </label>
      {showTare && (
        <label className={LABEL_CLASS}>
          {t("catalog.defaultTare")}
          <input type="number" min={0} max={10000} step={1} value={tare} onChange={(event) => setTare(event.target.value)} className={INPUT_CLASS} />
          <span className="text-xs font-normal text-[var(--color-text-muted)]">{t("catalog.defaultTareHint")}</span>
        </label>
      )}
    </CatalogModalForm>
  );
}
