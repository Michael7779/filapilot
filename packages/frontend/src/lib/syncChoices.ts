import { preselectDuplicates, type BambuSyncDecisions, type BambuSyncQuestion } from "@filapilot/shared";

// Antworten der Rueckfrage nach dem Abgleich mit der Bambu-Cloud (je Cloud-Spule): eine vorhandene Spule, "neu anlegen" oder -
// bei geteilten Druckern - "neu anlegen im Lager X".
export const NEW_SPOOL = "new";
export const UNDECIDED = "";

export function newSpoolIn(inventoryId: string): string {
  return `${NEW_SPOOL}:${inventoryId}`;
}

// Bei geteilten Druckern kann eine neue Spule in mehreren Lagern angelegt werden.
export function hasSeveralTargets(question: BambuSyncQuestion): boolean {
  return (question.targets?.length ?? 0) > 1;
}

// Sichere Treffer in verschiedenen Lagern: welche Spule gemeint ist, weiss nur der Benutzer.
function spansInventories(question: BambuSyncQuestion): boolean {
  return new Set(question.candidates.filter((candidate) => candidate.exact).map((candidate) => candidate.inventoryName)).size > 1;
}

// Vorausgewaehlt wird nur ein sicherer Treffer (gleiche Rollen sind austauschbar, jede nur einmal). "Neu anlegen" nur, wenn es
// gar nichts zu waehlen gibt - eine neue Cloud-Spule ist fast immer eine aus dem Bestand. Steht eine geloeschte Spule zur Wahl
// oder passen mehrere Lager bzw. verschieden benannte Farben, raet FilaPilot nichts. Abgeschickt wird erst nach "Uebernehmen".
export function initialChoices(questions: BambuSyncQuestion[]): Record<string, string> {
  const preselected = preselectDuplicates(
    questions.map((question) => ({
      key: question.cloudId,
      options: question.candidates
        .filter((candidate) => candidate.exact)
        .map((candidate) => ({ spoolId: candidate.spoolId, colorName: candidate.label, closeColor: true }))
    }))
  );
  return Object.fromEntries(
    questions.map((question) => {
      if (question.candidates.length === 0 && question.others.length === 0) {
        return [question.cloudId, hasSeveralTargets(question) ? UNDECIDED : NEW_SPOOL];
      }
      const choice = preselected.get(question.cloudId);
      const unsure = question.candidates.some((candidate) => candidate.archived) || spansInventories(question);
      return [question.cloudId, !unsure && choice?.kind === "spool" ? choice.spoolId : UNDECIDED];
    })
  );
}

export function toAnswers(
  questions: BambuSyncQuestion[],
  choices: Record<string, string>
): { decisions: BambuSyncDecisions; targets?: Record<string, string> } {
  const decisions: BambuSyncDecisions = {};
  const targets: Record<string, string> = {};
  for (const { cloudId } of questions) {
    const choice = choices[cloudId] ?? UNDECIDED;
    const [kind, inventoryId] = choice.split(":");
    if (kind === NEW_SPOOL) {
      decisions[cloudId] = null;
      if (inventoryId) {
        targets[cloudId] = inventoryId;
      }
    } else {
      decisions[cloudId] = choice || null;
    }
  }
  return { decisions, ...(Object.keys(targets).length > 0 ? { targets } : {}) };
}
