import { preselectDuplicates, type BambuPreviewRow } from "@filapilot/shared";
import { NEW_SPOOL, UNDECIDED } from "./syncChoices.js";

// Cloud-Import von Hand: welche Spule im Bestand ist welche Zeile? Vorausgewaehlt werden nur sichere Treffer (jede Spule einmal).
// Gibt es Vorschlaege, aber keinen sicheren, muss selbst gewaehlt werden; ohne Vorschlag wird neu angelegt.
export function initialLinks(rows: readonly BambuPreviewRow[]): Record<string, string> {
  const open = rows.filter((row) => !row.alreadyImported);
  const preselected = preselectDuplicates(
    open.map((row) => ({
      key: row.cloudId,
      options: row.candidates.filter((candidate) => candidate.exact).map((candidate) => ({ spoolId: candidate.spoolId, colorName: candidate.label, closeColor: true }))
    }))
  );
  return Object.fromEntries(
    open.map((row) => {
      const choice = preselected.get(row.cloudId);
      if (choice?.kind === "spool") {
        return [row.cloudId, choice.spoolId];
      }
      return [row.cloudId, row.candidates.length > 0 ? UNDECIDED : NEW_SPOOL];
    })
  );
}

export function hasUndecidedLink(links: Record<string, string>, cloudIds: readonly string[]): boolean {
  return cloudIds.some((cloudId) => links[cloudId] === UNDECIDED);
}

// Nur die ausgewaehlten Zeilen, die mit einer vorhandenen Spule verbunden werden sollen
export function linkInput(links: Record<string, string>, cloudIds: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    cloudIds.flatMap((cloudId) => {
      const spoolId = links[cloudId];
      return spoolId && spoolId !== NEW_SPOOL ? [[cloudId, spoolId]] : [];
    })
  );
}
