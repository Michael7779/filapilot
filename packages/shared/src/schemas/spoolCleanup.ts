import { z } from "zod";

// "Bestand aufraeumen": Spulen aus der Bambu-Cloud, die in Wahrheit eine schon angelegte, ungeoeffnete Spule sind, werden mit dieser
// zusammengefuehrt.

// Woran man gleiche Rollen unterscheidet.
export interface SpoolHint {
  purchasedAt: string | null;
  purchasePriceCents: number | null;
  location: string | null;
}

export interface CleanupSpool extends SpoolHint {
  spoolId: string;
  colorName: string;
  colorHex: string | null;
  createdAt: string;
  initialWeightG: number;
  remainingWeightG: number;
}

export interface CleanupCandidate extends CleanupSpool {
  // true = Farbe (fast) gleich
  closeColor: boolean;
}

export interface CleanupRow {
  cloud: CleanupSpool & { label: string };
  candidates: CleanupCandidate[];
}

export interface CleanupOverview {
  rows: CleanupRow[];
}

export const MAX_CLEANUP_MERGES = 200;

// Jede Spule darf in einem Auftrag nur einmal vorkommen (als Cloud-Spule ODER als Ziel).
export const cleanupInputSchema = z.object({
  merges: z
    .array(z.object({ cloudSpoolId: z.string().uuid(), targetSpoolId: z.string().uuid() }))
    .min(1)
    .max(MAX_CLEANUP_MERGES)
    .refine((merges) => new Set(merges.flatMap((merge) => [merge.cloudSpoolId, merge.targetSpoolId])).size === merges.length * 2)
});
export type CleanupInput = z.infer<typeof cleanupInputSchema>;

export interface CleanupResult {
  merged: number;
}
