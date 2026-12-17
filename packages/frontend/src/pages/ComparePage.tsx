import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import type { MaterialProfileEntry, SpoolWithRelations } from "@filapilot/shared";
import { CompareTable } from "../components/CompareTable.js";
import { FilamentAdvisor } from "../components/FilamentAdvisor.js";
import { useCurrentInventory } from "../hooks/useCurrentInventory.js";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { adviceTypes, parseAnswers, type AdvisorAnswers } from "../lib/filamentAdvisor.js";
import { normalizeSelection, optionsForSlot, setSlot, stockCounts, COMPARE_SLOTS, type CompareSelection } from "../lib/compareSelection.js";

const STORAGE_KEY = "filapilot.compare.v1";
const ADVISOR_KEY = "filapilot.advisor.v1";

function readSaved(key = STORAGE_KEY): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null");
  } catch {
    // Kaputter oder gesperrter Speicher: dann gilt die Vorgabe
    return null;
  }
}

function save(value: CompareSelection | AdvisorAnswers, key = STORAGE_KEY): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Speichern ist nur eine Bequemlichkeit - ohne Speicher bleibt die Auswahl bis zum Verlassen der Seite
  }
}

export function ComparePage(): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const { selectedId } = useCurrentInventory();
  const [params] = useSearchParams();
  const [entries, setEntries] = useState<MaterialProfileEntry[] | null>(null);
  const [spools, setSpools] = useState<SpoolWithRelations[] | null>(null);
  const [selection, setSelection] = useState<CompareSelection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<AdvisorAnswers>(() => parseAnswers(readSaved(ADVISOR_KEY)));

  useEffect(() => {
    apiRequest<MaterialProfileEntry[]>("/material-profiles")
      .then(setEntries)
      .catch((err: unknown) => setError(err instanceof ApiRequestError ? err.message : t("compare.loadFailed")));
  }, [t]);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    apiRequest<SpoolWithRelations[]>(`/spools?inventoryId=${selectedId}`)
      .then(setSpools)
      .catch(() => setSpools([]));
  }, [selectedId]);

  const counts = useMemo(() => stockCounts(spools ?? []), [spools]);

  useEffect(() => {
    if (entries && spools && selection === null) {
      const saved = readSaved();
      const wanted = params.get("typ");
      setSelection(normalizeSelection(wanted ? [wanted, ...(Array.isArray(saved) ? saved : [])] : saved, entries, counts));
    }
  }, [entries, spools, selection, params, counts]);

  if (error) {
    return <p className="text-sm text-[var(--color-danger)]">{error}</p>;
  }
  if (!entries || !selection) {
    return <div>{t("common.loading")}</div>;
  }

  function change(slot: number, type: string | null): void {
    if (!selection) {
      return;
    }
    const next = setSlot(selection, slot, type);
    setSelection(next);
    save(next);
  }

  function compareTypes(types: string[]): void {
    if (!entries) {
      return;
    }
    const next = normalizeSelection(types, entries, counts);
    setSelection(next);
    save(next);
  }

  // Jede Antwort belegt die Tabelle mit den Vorschlaegen vor; gibt es keinen, bleibt die Tabelle, wie sie ist
  function answer(next: AdvisorAnswers): void {
    setAnswers(next);
    save(next, ADVISOR_KEY);
    if (entries) {
      const suggested = adviceTypes(entries, next, counts);
      if (suggested.length > 0) {
        compareTypes(suggested);
      }
    }
  }

  const slots = Array.from({ length: COMPARE_SLOTS }, (_unused, index) => ({
    selected: entries.find((entry) => entry.type === selection[index]) ?? null,
    options: optionsForSlot(index, selection, entries, i18n.language)
  }));

  return (
    <div className="flex flex-col gap-4">
      <FilamentAdvisor entries={entries} counts={counts} answers={answers} onChange={answer} onCompare={compareTypes} />
      <p className="text-sm text-[var(--color-text-secondary)]">{t("compare.hint")}</p>
      <CompareTable slots={slots} counts={counts} onChange={change} />
    </div>
  );
}
