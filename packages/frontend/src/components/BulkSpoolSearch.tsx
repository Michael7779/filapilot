import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { parseBulkQuery, searchColorCandidates, type ColorCandidate } from "@filapilot/shared";
import { ColorDot } from "./SpoolViews.js";

interface BulkSpoolSearchProps {
  // Material-Farb-Paare des gewaehlten Herstellers
  candidates: ColorCandidate[];
  ownedMaterialIds: ReadonlySet<string>;
  onAdd: (candidate: ColorCandidate, count: number) => void;
}

// Schnellerfassung: "5 basic weiss" + Eingabetaste legt fuenf Spulen in die Liste. Pfeiltasten waehlen, Klick geht auch.
export function BulkSpoolSearch({ candidates, ownedMaterialIds, onAdd }: BulkSpoolSearchProps): React.JSX.Element {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const { count, terms } = parseBulkQuery(query);
  const hits = searchColorCandidates(candidates, terms, ownedMaterialIds);
  const highlighted = Math.min(active, Math.max(0, hits.length - 1));

  function add(candidate: ColorCandidate): void {
    onAdd(candidate, count);
    setQuery("");
    setActive(0);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((highlighted + step + hits.length) % Math.max(1, hits.length));
    } else if (event.key === "Enter") {
      // nie das ganze Formular abschicken
      event.preventDefault();
      const hit = hits[highlighted];
      if (hit) {
        add(hit);
      }
    } else if (event.key === "Escape" && query) {
      // erst die Eingabe leeren, das zweite ESC schliesst den Dialog
      event.stopPropagation();
      setQuery("");
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <label className="flex flex-col gap-1 text-sm font-medium text-[var(--color-text-secondary)]">
        {t("spools.bulk.search")}
        <input
          type="text"
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="bulk-search-results"
          autoComplete="off"
          value={query}
          placeholder={t("spools.bulk.searchPlaceholder")}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
          className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-primary)]"
        />
      </label>
      {hits.length > 0 && (
        <ul id="bulk-search-results" role="listbox" className="overflow-hidden rounded-lg border border-[var(--color-border)]">
          {hits.map((hit, index) => (
            <li key={`${hit.materialId}|${hit.colorName}`} role="option" aria-selected={index === highlighted}>
              <button
                type="button"
                onClick={() => add(hit)}
                onMouseEnter={() => setActive(index)}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${index === highlighted ? "bg-[var(--color-accent-bg)]" : ""}`}
              >
                <ColorDot hex={hit.colorHex} size="h-4 w-4" />
                <span className="min-w-0 flex-1">
                  {hit.materialName} · {hit.colorName}
                </span>
                <span className="text-xs text-[var(--color-text-muted)]">{t("spools.bulk.searchAdd", { count })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {terms.length > 0 && hits.length === 0 && <p className="text-xs text-[var(--color-text-muted)]">{t("spools.bulk.searchNone")}</p>}
    </div>
  );
}
