import { useTranslation } from "react-i18next";
import type { GroupOrder } from "../../hooks/useGroupOrder.js";
import { sortAlphabetically } from "../../lib/sortAlphabetically.js";

interface GroupOrderBarProps {
  order: GroupOrder;
  // Knopf rechts: in der eigenen Liste "schicken", in der Sammelbestellung "uebernehmen"
  action?: { label: string; onClick: () => void } | undefined;
}

// Umschalter "Meine Liste" / "Sammelbestellung bei ..."; ohne Verbindung unsichtbar.
export function GroupOrderBar({ order, action }: GroupOrderBarProps): React.JSX.Element | null {
  const { t, i18n } = useTranslation();
  if (order.sources.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[var(--color-border)] bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
          {t("groupOrder.list")}
          <select
            value={order.group?.connectionId ?? ""}
            onChange={(event) => order.choose(event.target.value || null)}
            className="max-w-full rounded-lg border border-[var(--color-border)] px-2 py-1.5"
          >
            <option value="">{t("groupOrder.own")}</option>
            {sortAlphabetically(order.sources, (source) => source.name, i18n.language).map((source) => (
              <option key={source.connectionId} value={source.connectionId}>
                {t("groupOrder.at", { name: source.name })}
              </option>
            ))}
          </select>
        </label>
        {action && (
          <button type="button" onClick={action.onClick} className="rounded-lg border px-3 py-1.5 text-sm font-medium" style={{ color: "var(--accent)", borderColor: "var(--accent)" }}>
            {action.label}
          </button>
        )}
      </div>
      {order.group && <p className="text-xs text-[var(--color-text-muted)]">{t("groupOrder.hint", { name: order.group.name })}</p>}
    </div>
  );
}
