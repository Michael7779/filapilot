import type { MaterialProfileEntry } from "@filapilot/shared";

export interface ProfileHint {
  key: string;
  // Schluessel in compare.* fuer den Text; warn = Nachteil (gelb)
  textKey: string;
  warn: boolean;
}

// Die wichtigsten Hinweise zu einer Materialart in der Spulenansicht: Nachteile gelb, dazu "ohne Gehaeuse druckbar" als Pluspunkt.
export function profileHints(profile: MaterialProfileEntry): ProfileHint[] {
  const hints: ProfileHint[] = [];
  hints.push(profile.enclosure ? { key: "enclosure", textKey: "spools.profile.enclosure", warn: true } : { key: "enclosure", textKey: "spools.profile.noEnclosure", warn: false });
  if (profile.drying > 0) {
    hints.push({ key: "drying", textKey: `spools.profile.drying.${profile.drying}`, warn: profile.drying === 2 });
  }
  if (profile.abrasive) {
    hints.push({ key: "abrasive", textKey: "spools.profile.abrasive", warn: true });
  }
  if (profile.odor > 0) {
    hints.push({ key: "odor", textKey: `spools.profile.odor.${profile.odor}`, warn: profile.odor === 2 });
  }
  if (profile.warping > 0) {
    hints.push({ key: "warping", textKey: `spools.profile.warping.${profile.warping}`, warn: profile.warping === 2 });
  }
  return hints;
}
