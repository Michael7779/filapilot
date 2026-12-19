import { useTranslation } from "react-i18next";

export type WishlistTab = "list" | "order" | "settlement";

interface WishlistTabBarProps {
  tab: WishlistTab;
  setTab: (tab: WishlistTab) => void;
  orderCount: number;
  startAdd: () => void;
}

export function WishlistTabBar({ tab, setTab, orderCount, startAdd }: WishlistTabBarProps): React.JSX.Element {
  const { t } = useTranslation();
  const tabButton = (value: WishlistTab, label: string): React.JSX.Element => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === value}
      onClick={() => setTab(value)}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium md:px-4 ${tab === value ? "text-white" : "text-[var(--color-text-secondary)]"}`}
      style={tab === value ? { backgroundColor: "var(--accent)" } : undefined}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="tablist" className="flex gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1">
        {tabButton("list", t("wishlist.tabs.list"))}
        {tabButton("order", t("wishlist.tabs.order", { count: orderCount }))}
        {tabButton("settlement", t("wishlist.tabs.settlement"))}
      </div>
      {tab !== "settlement" && (
        <button
          type="button"
          onClick={startAdd}
          aria-label={t("wishlist.addTitle")}
          className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-white md:px-4"
          style={{ backgroundColor: "var(--accent)" }}
        >
          <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M10 4v12M4 10h12" />
          </svg>
          <span className="hidden md:inline">{t("wishlist.addTitle")}</span>
        </button>
      )}
    </div>
  );
}
