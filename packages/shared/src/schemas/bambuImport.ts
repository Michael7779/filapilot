import { z } from "zod";
import type { SpoolHint } from "./spoolCleanup.js";

export const BAMBU_MAX_SPOOLS = 1000;
export const BAMBU_MAX_IMPORT = 500;

export const bambuRegionSchema = z.enum(["global", "china"]);
export type BambuRegion = z.infer<typeof bambuRegionSchema>;

export const bambuLoginInputSchema = z.object({
  account: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(200),
  region: bambuRegionSchema,
  // Verbindung fuer dieses Lager merken (nur Besitzer)
  remember: z.boolean().default(false)
});
export type BambuLoginInput = z.infer<typeof bambuLoginInputSchema>;

export const bambuVerifyInputSchema = z.object({
  sessionId: z.string().min(10).max(100),
  code: z.string().trim().min(4).max(12)
});
export type BambuVerifyInput = z.infer<typeof bambuVerifyInputSchema>;

export const bambuResendInputSchema = z.object({ sessionId: z.string().min(10).max(100) });
export type BambuResendInput = z.infer<typeof bambuResendInputSchema>;

// Ausweichweg: die Filamentliste (Antwort von .../my/filament/v2 oder nur das "hits"-Feld) als JSON.
export const bambuFileInputSchema = z.object({ hits: z.array(z.unknown()).max(BAMBU_MAX_SPOOLS) });
export type BambuFileInput = z.infer<typeof bambuFileInputSchema>;

export const bambuImportInputSchema = z.object({
  cloudIds: z.array(z.string().min(1).max(64)).min(1).max(BAMBU_MAX_IMPORT),
  updateExisting: z.boolean().default(false),
  // cloudId -> Id einer bereits vorhandenen, ungeoeffneten Spule, die der Benutzer statt Neuanlegen verknuepfen moechte
  // (siehe BambuPreviewRow.suggestedMatch). Nicht angegeben = normal neu anlegen.
  linkToSpoolId: z.record(z.string().min(1).max(64), z.string().uuid()).optional().default({})
});
export type BambuImportInput = z.infer<typeof bambuImportInputSchema>;

// Eine Spule der Bambu-Cloud, nur die Felder, die FilaPilot braucht. Alles andere wird ignoriert.
export const bambuSpoolSchema = z.object({
  id: z.union([z.number().int(), z.string().min(1).max(64)]).transform((value) => String(value)),
  filamentVendor: z.string().max(120).nullish(),
  filamentType: z.string().max(60).nullish(),
  filamentName: z.string().max(120).nullish(),
  color: z.string().max(20).nullish(),
  netWeight: z.number().finite().nullish(),
  totalNetWeight: z.number().finite().nullish(),
  status: z.number().int().nullish(),
  inPrinter: z.boolean().nullish(),
  deviceName: z.string().max(120).nullish(),
  // Notiz aus der Bambu-App. Bewusst ohne Laengenpruefung: eine zu lange Notiz soll die Spule nicht verwerfen, sondern wird beim
  // Zuordnen auf die Laenge gekuerzt, die FilaPilot speichert (bambuImportService.mapBambuSpool).
  note: z.string().nullish(),
  // Wo die Spule laut Cloud liegt (Seriennummer des Druckers, AMS, Fach). Nicht dokumentiert, deshalb ohne Typpruefung: unerwartete
  // Werte duerfen die Spule nicht verwerfen, sie werden bei der AMS-Zuordnung einfach nicht benutzt.
  devId: z.unknown().optional(),
  amsId: z.unknown().optional(),
  slotId: z.unknown().optional()
});
export type BambuSpool = z.infer<typeof bambuSpoolSchema>;

export interface BambuConnectionInfo {
  connected: boolean;
  // Bambu hat die gemerkte Anmeldung abgelehnt: nicht mehr verbunden, bis sich jemand neu anmeldet
  expired: boolean;
  region: BambuRegion | null;
  connectedByName: string | null;
  connectedAt: string | null;
  tokenExpiresAt: string | null;
  lastSyncAt: string | null;
  lastSyncSummary: string | null;
  // Letzter Versuch (auch fehlgeschlagen), ob automatisch, und der Fehler des letzten Versuchs
  lastAttemptAt: string | null;
  lastSyncAuto: boolean;
  lastSyncError: string | null;
  // Intervall des automatischen Abgleichs laut Einstellungen in Minuten (0 = aus)
  autoSyncMinutes: number;
  // So viele neue Cloud-Spulen warten darauf, dass jemand entscheidet, ob sie zu einer ungeoeffneten Spule im Bestand gehoeren
  pendingSpools: number;
}

// Eine Spule im Bestand, die zu einer neuen Cloud-Spule passen koennte: eine noch nicht verbundene (mit Kaufdatum, Preis und Lagerort, um
// gleiche Rollen zu unterscheiden) oder - nur bei einer angebrochenen Cloud-Spule - eine, deren Cloud-Eintrag geloescht wurde.
export interface BambuSyncCandidate extends SpoolHint {
  spoolId: string;
  label: string;
  colorHex: string | null;
  // true = Farbe (fast) gleich - dann ist das mit hoher Wahrscheinlichkeit dieselbe Spule
  closeColor: boolean;
  // true = in der Cloud geloeschte Spule (wird bei "verwenden" zurueckgeholt, nicht als ungeoeffnet verknuepft)
  archived: boolean;
  // true = gleiches Material, gleiche Farbe, unbenutzt: wird vorausgewaehlt
  exact: boolean;
  // Restgewicht in FilaPilot, wenn die Spule schon als geoeffnet gilt; null = ungeoeffnet
  openedRemainingG: number | null;
  // Nur bei geteilten Druckern: in welchem Lager die Spule liegt
  inventoryName?: string;
}

// Eine weitere unbenutzte Spule, die nicht vorgeschlagen wird, aber gewaehlt werden kann.
export interface BambuSpoolOption {
  spoolId: string;
  label: string;
  inventoryName?: string;
}

// Eine neue Spule aus der Cloud, bei der der Abgleich nicht allein entscheidet, sondern nachfragt.
export interface BambuSyncQuestion {
  cloudId: string;
  label: string;
  colorHex: string | null;
  remainingG: number;
  totalG: number;
  candidates: BambuSyncCandidate[];
  others: BambuSpoolOption[];
  // Nur bei geteilten Druckern: Lager, in denen die Spule neu angelegt werden kann (das abgeglichene zuerst)
  targets?: { inventoryId: string; name: string }[];
}

// Antwort auf die Rueckfragen: Cloud-ID -> ID der ungeoeffneten Spule, mit der verknuepft wird, oder null = als neue Spule anlegen.
// "targets" (Cloud-ID -> Lager) sagt bei geteilten Druckern, in welchem Lager eine neue Spule angelegt wird.
const atMost200 = (entries: object): boolean => Object.keys(entries).length <= 200;
export const bambuSyncDecisionsSchema = z.object({
  decisions: z.record(z.string().min(1).max(200), z.string().uuid().nullable()).refine(atMost200).default({}),
  targets: z.record(z.string().min(1).max(200), z.string().uuid()).refine(atMost200).default({})
});
export type BambuSyncDecisions = z.infer<typeof bambuSyncDecisionsSchema>["decisions"];

export interface BambuSyncSummary {
  created: number;
  updated: number;
  unchanged: number;
  restored: number;
  archived: number;
  skipped: number;
  // true = ungewoehnlich viele oder alle Spulen fehlten in der Cloud, es wurde bewusst nichts archiviert
  archiveBlocked: boolean;
  manufacturersCreated: number;
  materialsCreated: number;
  // Statt neu angelegt: mit einer bereits vorhandenen, eindeutig passenden ungeoeffneten Spule verknuepft
  // (gleicher Hersteller/Material/Farbe) - verhindert doppelten Bestand ohne Rueckfrage (Sync laeuft unbeaufsichtigt).
  linked: number;
  // Neue Cloud-Spulen mit passenden ungeoeffneten Spulen im Bestand: noch NICHT angelegt, es wird erst nachgefragt.
  pending: BambuSyncQuestion[];
}

export interface BambuLoginResult {
  status: "ok" | "code_required" | "tfa_unsupported";
  sessionId: string | null;
}

export interface BambuPreviewRow {
  cloudId: string;
  vendor: string;
  materialName: string;
  colorHex: string | null;
  colorName: string;
  remainingG: number;
  totalG: number;
  status: number | null;
  inPrinter: boolean;
  deviceName: string | null;
  alreadyImported: boolean;
  manufacturerExists: boolean;
  materialExists: boolean;
  // Spulen im Bestand, die dieselbe sein koennten, und weitere unbenutzte zur freien Wahl (leer bei schon uebernommenen)
  candidates: BambuSyncCandidate[];
  others: BambuSpoolOption[];
}

export interface BambuPreview {
  rows: BambuPreviewRow[];
  // Eintraege der Quelle, die kein gueltiges Spulen-Format hatten
  skipped: number;
}

export interface BambuImportSummary {
  created: number;
  updated: number;
  skipped: number;
  manufacturersCreated: number;
  materialsCreated: number;
  // Mit einer bestehenden ungeoeffneten Spule verknuepft statt neu angelegt (siehe BambuSyncSummary.linked).
  linked: number;
}
