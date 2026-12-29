import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TakeoverResult, WishlistItem } from "@filapilot/shared";
import { useAction } from "../../hooks/useAction.js";
import { apiRequest } from "../../lib/api.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";
import { useInventoryStore } from "../../stores/useInventoryStore.js";
import { Dialog } from "../Dialog.js";
import { Field, inputClass } from "../settings/SettingsParts.js";

interface TakeoverDialogProps {
  connection: { connectionId: string; name: string };
  // Eigene Artikel der Bestellliste dort, die noch nicht uebernommen sind
  items: WishlistItem[];
  onClose: () => void;
  onDone: () => void;
}

// Nach der Lieferung: die eigenen Artikel aus der Sammelbestellung als Spulen ins eigene Lager
export function TakeoverDialog({ connection, items, onClose, onDone }: TakeoverDialogProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { busy, error, run } = useAction();
  const inventories = useInventoryStore((state) => state.ownInventories);
  const writable = sortAlphabetically(inventories.filter((inventory) => inventory.role !== "VIEWER"), (inventory) => inventory.name, i18n.language);
  const [inventoryId, setInventoryId] = useState(writable[0]?.id ?? "");
  const [purchasedAt, setPurchasedAt] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set(items.map((item) => item.id)));
  const [result, setResult] = useState<TakeoverResult | null>(null);

  const toggle = (id: string, checked: boolean): void => {
    const next = new Set(selected);
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    setSelected(next);
  };

  const submit = (): Promise<void> =>
    run(async () => {
      const body = { inventoryId, itemIds: [...selected], purchasedAt: purchasedAt || null };
      setResult(await apiRequest<TakeoverResult>(`/group-order/${connection.connectionId}/takeover`, { method: "POST", body: JSON.stringify(body) }));
      onDone();
    });

  if (result) {
    return (
      <Dialog title={t("groupOrder.takeoverTitle")} onClose={onClose}>
        <p className="text-sm">{t("groupOrder.takenOver", { count: result.created })}</p>
        {result.skipped.map((entry) => (
          <p key={entry.title} className="text-sm text-[var(--color-danger)]">
            {entry.title}: {t(`groupOrder.skipped.${entry.reason}`)}
          </p>
        ))}
      </Dialog>
    );
  }

  return (
    <Dialog
      title={t("groupOrder.takeoverTitle")}
      onClose={onClose}
      error={error}
      submit={{ label: t("groupOrder.takeover"), disabled: busy || !inventoryId || selected.size === 0, onSubmit: () => void submit() }}
      wide
    >
      <p className="text-sm text-[var(--color-text-secondary)]">{items.length === 0 ? t("groupOrder.nothingToTake") : t("groupOrder.takeoverHint", { name: connection.name })}</p>
      {items.map((item) => (
        <label key={item.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={selected.has(item.id)} onChange={(event) => toggle(item.id, event.target.checked)} />
          <span className="min-w-0">
            {item.quantity}x {item.title}
          </span>
        </label>
      ))}
      <Field label={t("groupOrder.intoInventory")}>
        <select value={inventoryId} onChange={(event) => setInventoryId(event.target.value)} className={inputClass}>
          {writable.map((inventory) => (
            <option key={inventory.id} value={inventory.id}>
              {inventory.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("groupOrder.purchasedAt")}>
        <input type="date" value={purchasedAt} onChange={(event) => setPurchasedAt(event.target.value)} className={inputClass} />
      </Field>
    </Dialog>
  );
}
