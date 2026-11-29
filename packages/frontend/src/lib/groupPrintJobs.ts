import type { PrintJobWithNames } from "@filapilot/shared";

export interface PrintGroup {
  // Kennung des ersten Eintrags - nur als Listen-Schluessel
  key: string;
  name: string;
  startedAt: Date;
  succeeded: boolean;
  filamentUsedG: number;
  // null, sobald bei einer beteiligten Spule der Preis fehlt (eine Teilsumme wuerde in die Irre fuehren)
  costCents: number | null;
  spoolLabels: string[];
}

// Ein mehrfarbiger Druck steht je Spule als eigener Eintrag in der Liste - hier wird wieder ein Druck daraus.
export function groupPrintJobs(jobs: readonly PrintJobWithNames[]): PrintGroup[] {
  const groups = new Map<string, PrintGroup>();
  for (const job of jobs) {
    const startedAt = new Date(job.startedAt);
    const finished = job.finishedAt ? new Date(job.finishedAt).getTime() : "";
    const id = JSON.stringify([job.printerId, job.name, startedAt.getTime(), finished, job.succeeded]);
    const group = groups.get(id);
    if (!group) {
      groups.set(id, {
        key: job.id,
        name: job.name,
        startedAt,
        succeeded: job.succeeded,
        filamentUsedG: job.filamentUsedG,
        costCents: job.costCents,
        spoolLabels: [job.spoolLabel]
      });
      continue;
    }
    group.filamentUsedG += job.filamentUsedG;
    group.costCents = group.costCents === null || job.costCents === null ? null : group.costCents + job.costCents;
    if (!group.spoolLabels.includes(job.spoolLabel)) {
      group.spoolLabels.push(job.spoolLabel);
    }
  }
  return [...groups.values()];
}
