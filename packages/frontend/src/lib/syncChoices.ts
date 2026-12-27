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

// Passende Spulen in verschiedenen Lagern: welche gemeint ist, weiss nur der Benutzer.
function spansInventories(question: BambuSyncQuestion): boolean {
  return new Set(question.candidates.filter((candidate) => candidate.closeColor).map((candidate) => candidate.inventoryName)).size > 1;
}

// Vorauswahl: gleiche Rollen sind austauschbar (die aelteste freie wird gewaehlt, jede nur einmal); passen verschieden benannte
// Farben oder Spulen in verschiedenen Lagern, muss selbst gewaehlt werden; sonst "neu anlegen" (bei mehreren moeglichen Lagern
// auch das selbst). Steht eine archivierte Spule zur Wahl, raet FilaPilot nichts. Abgeschickt wird erst nach "Uebernehmen".
export function initialChoices(questions: BambuSyncQuestion[]): Record<string, string> {
  const preselected = preselectDuplicates(
    questions.map((question) => ({
      key: question.cloudId,
      options: question.candidates.map((candidate) => ({ spoolId: candidate.spoolId, colorName: candidate.label, closeColor: candidate.closeColor }))
    }))
  );
  return Object.fromEntries(
    questions.map((question) => {
      const choice = preselected.get(question.cloudId);
      if (question.candidates.some((candidate) => candidate.archived) || spansInventories(question)) {
        return [question.cloudId, UNDECIDED];
      }
      if (choice?.kind === "spool") {
        return [question.cloudId, choice.spoolId];
      }
      return [question.cloudId, choice?.kind === "unsure" || hasSeveralTargets(question) ? UNDECIDED : NEW_SPOOL];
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
