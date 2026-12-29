import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Manufacturer, Material, SendResult, SendWishesPreview } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { apiRequest } from "../../lib/api.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { Dialog } from "../Dialog.js";
import { Field, inputClass } from "../settings/SettingsParts.js";

export interface SendableWish {
  id: string;
  title: string;
  quantity: number;
}

type Entry = SendWishesPreview["entries"][number];

interface MappingProps {
  entry: Entry;
  manufacturers: Manufacturer[];
  materials: Material[];
  choice: { manufacturerId: string | null; materialId: string | null };
  onChange: (choice: { manufacturerId: string | null; materialId: string | null }) => void;
}

// Hersteller und Material beim Gastgeber: ueber den Namen vorgeschlagen, sonst hier waehlen
function Mapping({ entry, manufacturers, materials, choice, onChange }: MappingProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const fitting = materials.filter((material) => material.manufacturerId === null || material.manufacturerId === choice.manufacturerId);
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3">
      <p className="text-sm font-medium">
        {entry.quantity}x {entry.title}
      </p>
      {entry.isFilament && (
        <>
          <Field label={t("spools.manufacturer")}>
            <select value={choice.manufacturerId ?? ""} onChange={(event) => onChange({ manufacturerId: event.target.value || null, materialId: null })} className={inputClass}>
              <option value="">{t("groupOrder.unmatched", { name: entry.manufacturerName ?? "–" })}</option>
              {sortAlphabetically(manufacturers, (manufacturer) => manufacturer.name, i18n.language).map((manufacturer) => (
                <option key={manufacturer.id} value={manufacturer.id}>
                  {manufacturer.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("spools.material")}>
            <select value={choice.materialId ?? ""} onChange={(event) => onChange({ ...choice, materialId: event.target.value || null })} className={inputClass}>
              <option value="">{t("groupOrder.unmatched", { name: entry.materialName ?? "–" })}</option>
              {sortAlphabetically(fitting, (material) => material.name, i18n.language).map((material) => (
                <option key={material.id} value={material.id}>
                  {material.name}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
    </div>
  );
}

interface SendWishesDialogProps {
  kind: "filament" | "sizzle";
  connection: { connectionId: string; name: string };
  // Bei mehreren Sammelbestellungen: wohin
  connections: readonly { connectionId: string; name: string }[];
  onConnection: (connectionId: string) => void;
  wishes: SendableWish[];
  onClose: () => void;
  onDone: () => void;
}

// Eigene Wuensche in die Sammelbestellung schicken
export function SendWishesDialog({ kind, connection, connections, onConnection, wishes, onClose, onDone }: SendWishesDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(wishes.map((wish) => wish.id)));
  const [preview, setPreview] = useState<SendWishesPreview | null>(null);
  const [choices, setChoices] = useState<Record<string, { manufacturerId: string | null; materialId: string | null }>>({});
  const [result, setResult] = useState<SendResult | null>(null);
  const base = `/group-order/${connection.connectionId}`;

  const toggle = (id: string, checked: boolean): void => {
    const next = new Set(selected);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setSelected(next);
  };

  const finish = (sent: SendResult): void => {
    setResult(sent);
    onDone();
  };

  const submit = (): Promise<void> =>
    run(async () => {
      if (kind === "sizzle") {
        finish(await apiRequest<SendResult>(`${base}/sizzle`, { method: "POST", body: JSON.stringify({ wishIds: [...selected] }) }));
        return;
      }
      if (!preview) {
        const loaded = await apiRequest<SendWishesPreview>(`${base}/wishes/preview`, { method: "POST", body: JSON.stringify({ itemIds: [...selected] }) });
        setChoices(Object.fromEntries(loaded.entries.map((entry) => [entry.itemId, { manufacturerId: entry.remoteManufacturerId, materialId: entry.remoteMaterialId }])));
        setPreview(loaded);
        return;
      }
      const entries = preview.entries.map((entry) => ({ itemId: entry.itemId, ...(choices[entry.itemId] ?? { manufacturerId: null, materialId: null }) }));
      finish(await apiRequest<SendResult>(`${base}/wishes`, { method: "POST", body: JSON.stringify({ entries }) }));
    });

  if (result) {
    return (
      <Dialog title={t("groupOrder.sendTitle", { name: connection.name })} onClose={onClose}>
        <p className="text-sm">{t("groupOrder.sent", { count: result.sent })}</p>
        {result.failed.map((entry) => (
          <p key={entry.title} className="text-sm text-[var(--color-danger)]">
            {entry.title}: {entry.message}
          </p>
        ))}
      </Dialog>
    );
  }

  const label = kind === "filament" && !preview ? t("groupOrder.next") : t("groupOrder.send");
  return (
    <Dialog
      title={t("groupOrder.sendTitle", { name: connection.name })}
      onClose={onClose}
      error={error}
      submit={{ label, disabled: busy || selected.size === 0, onSubmit: () => void submit() }}
      wide
    >
      <p className="text-sm text-[var(--color-text-secondary)]">{wishes.length === 0 ? t("groupOrder.nothingToSend") : t("groupOrder.sendHint")}</p>
      {!preview && connections.length > 1 && (
        <Field label={t("groupOrder.target")}>
          <select value={connection.connectionId} onChange={(event) => onConnection(event.target.value)} className={inputClass}>
            {sortAlphabetically(connections, (entry) => entry.name, i18n.language).map((entry) => (
              <option key={entry.connectionId} value={entry.connectionId}>
                {entry.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {!preview &&
        wishes.map((wish) => (
          <label key={wish.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={selected.has(wish.id)} onChange={(event) => toggle(wish.id, event.target.checked)} />
            <span className="min-w-0">
              {wish.quantity}x {wish.title}
            </span>
          </label>
        ))}
      {preview?.entries.map((entry) => (
        <Mapping
          key={entry.itemId}
          entry={entry}
          manufacturers={preview.manufacturers}
          materials={preview.materials}
          choice={choices[entry.itemId] ?? { manufacturerId: null, materialId: null }}
          onChange={(choice) => setChoices({ ...choices, [entry.itemId]: choice })}
        />
      ))}
    </Dialog>
  );
}
