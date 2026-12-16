// Die Person wird nur mitgeschickt, wenn sie sich gegenueber dem bisherigen Besitzer aendert ("" = nichts gewaehlt)
export function personToSend(selected: string, currentOwnerId: string | null): string | undefined {
  return selected !== "" && selected !== currentOwnerId ? selected : undefined;
}
