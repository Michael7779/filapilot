

export function SectionCard({
  title,
  children
}: {
  title: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-white p-5">
      <h3 className="text-sm font-bold">{title}</h3>
      {children}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
      {label}
      {children}
    </label>
  );
}

export const inputClass =
  "w-full min-w-0 rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]";
