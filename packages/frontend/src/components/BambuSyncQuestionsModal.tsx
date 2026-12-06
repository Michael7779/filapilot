import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { preselectDuplicates, type BambuSyncDecisions, type BambuSyncQuestion, type BambuSyncSummary } from "@filapilot/shared";
import { apiRequest, ApiRequestError } from "../lib/api.js";
import { describeSpoolHint } from "../lib/spoolHint.js";

interface BambuSyncQuestionsModalProps {
  inventoryId: string;
  questions: BambuSyncQuestion[];
  // Antwort wurde abgeschickt: das Ergebnis des erneuten Abgleichs (kann neue Rueckfragen enthalten)
  onDone: (summary: BambuSyncSummary) => void;
  // "Spaeter entscheiden" oder ESC: nichts wird angelegt, die Fragen bleiben offen
  onLater: () => void;
}

const NEW_SPOOL = "new";
const UNDECIDED = "";

// Vorauswahl: gleiche Rollen sind austauschbar (die aelteste freie wird gewaehlt, jede nur einmal); passen verschieden benannte
// Farben, muss selbst gewaehlt werden (nichts vorgewaehlt); sonst "neu anlegen". Steht eine archivierte Spule zur Wahl, raet FilaPilot
// nichts: der Benutzer muss selbst antworten. Abgeschickt wird erst nach "Uebernehmen".
function initialChoices(questions: BambuSyncQuestion[]): Record<string, string> {
  const preselected = preselectDuplicates(
    questions.map((question) => ({
      key: question.cloudId,
      options: question.candidates.map((candidate) => ({ spoolId: candidate.spoolId, colorName: candidate.label, closeColor: candidate.closeColor }))
    }))
  );
  return Object.fromEntries(
    questions.map((question) => {
      const choice = preselected.get(question.cloudId);
      if (question.candidates.some((candidate) => candidate.archived)) {
        return [question.cloudId, UNDECIDED];
      }
      if (choice?.kind === "spool") {
        return [question.cloudId, choice.spoolId];
      }
      return [question.cloudId, choice?.kind === "unsure" ? UNDECIDED : NEW_SPOOL];
    })
  );
}

function isTaken(choices: Record<string, string>, cloudId: string, spoolId: string): boolean {
  return Object.entries(choices).some(([other, value]) => other !== cloudId && value === spoolId);
}

function toDecisions(questions: BambuSyncQuestion[], choices: Record<string, string>): BambuSyncDecisions {
  return Object.fromEntries(questions.map((question) => [question.cloudId, choices[question.cloudId] === NEW_SPOOL ? null : (choices[question.cloudId] ?? null)]));
}

// Rueckfrage nach dem Abgleich mit der Bambu-Cloud: eine neue Cloud-Spule koennte eine ungeoeffnete Spule sein, die schon im Bestand liegt,
// oder eine angebrochene, die in der Cloud geloescht (und deshalb archiviert) wurde und zurueckgekehrt ist.
export function BambuSyncQuestionsModal({ inventoryId, questions, onDone, onLater }: BambuSyncQuestionsModalProps): React.JSX.Element {
  const { t, i18n } = useTranslation();
  const [choices, setChoices] = useState<Record<string, string>>(() => initialChoices(questions));
  const incomplete = Object.values(choices).includes(UNDECIDED);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape" && !busy) {
        onLater();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onLater]);

  function choose(cloudId: string, value: string): void {
    setChoices((current) => ({ ...current, [cloudId]: value }));
  }

  async function handleApply(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const summary = await apiRequest<BambuSyncSummary>(`/inventories/${inventoryId}/bambu-import/sync`, {
        method: "POST",
        body: JSON.stringify({ decisions: toDecisions(questions, choices) })
      });
      onDone(summary);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : t("bambu.failed"));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-questions-title"
        className="flex max-h-[90dvh] w-full max-w-[640px] flex-col gap-4 overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white p-6"
      >
        <h2 id="sync-questions-title" className="text-lg font-bold">
          {t("bambu.questions.title", { count: questions.length })}
        </h2>
        <p className="text-sm text-[var(--color-text-secondary)]">{t("bambu.questions.intro")}</p>
        {questions.map((question) => (
          <fieldset key={question.cloudId} className="flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--color-border)] p-3">
            <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
              <span
                className="h-4 w-4 shrink-0 rounded-full border border-[var(--color-border)]"
                style={{ backgroundColor: question.colorHex ?? "#cccccc" }}
                aria-hidden="true"
              />
              {question.label}
            </legend>
            <p className="text-xs text-[var(--color-text-muted)]">
              {t("bambu.questions.cloudInfo", { remaining: Math.round(question.remainingG), total: Math.round(question.totalG) })}
            </p>
            {question.candidates.map((candidate) => (
              <label key={candidate.spoolId} className="flex cursor-pointer items-center gap-3 text-sm">
                <input
                  type="radio"
                  name={question.cloudId}
                  checked={choices[question.cloudId] === candidate.spoolId}
                  disabled={isTaken(choices, question.cloudId, candidate.spoolId)}
                  onChange={() => choose(question.cloudId, candidate.spoolId)}
                />
                <span
                  className="h-4 w-4 shrink-0 rounded-full border border-[var(--color-border)]"
                  style={{ backgroundColor: candidate.colorHex ?? "#cccccc" }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  {t(candidate.archived ? "bambu.questions.restoreExisting" : "bambu.questions.useExisting", { label: candidate.label })}
                  <span className="block text-xs text-[var(--color-text-muted)]">{describeSpoolHint(t, i18n.language, candidate)}</span>
                </span>
                {candidate.closeColor && <span className="text-xs text-[var(--color-text-muted)]">{t("bambu.questions.sameColor")}</span>}
              </label>
            ))}
            <label className="flex cursor-pointer items-center gap-3 text-sm">
              <input
                type="radio"
                name={question.cloudId}
                checked={choices[question.cloudId] === NEW_SPOOL}
                onChange={() => choose(question.cloudId, NEW_SPOOL)}
              />
              <span>{t("bambu.questions.createNew")}</span>
            </label>
          </fieldset>
        ))}
        <p className="text-xs text-[var(--color-text-muted)]">{t("bambu.questions.hint")}</p>
        {incomplete && <p className="text-sm text-[var(--color-text-secondary)]">{t("bambu.questions.incomplete")}</p>}
        {error && <p className="text-sm text-[var(--color-danger)]">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onLater}
            className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-sm font-medium disabled:opacity-60"
          >
            {t("bambu.questions.later")}
          </button>
          <button
            type="button"
            disabled={busy || incomplete}
            onClick={() => void handleApply()}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "var(--accent)" }}
          >
            {busy ? t("common.loading") : t("bambu.questions.apply")}
          </button>
        </div>
      </div>
    </div>
  );
}
