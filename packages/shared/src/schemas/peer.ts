import { z } from "zod";
import { inventorySchema } from "./inventory.js";

// Verbindungen zwischen FilaPilot-Installationen (docs/design/instanzen-verbinden.md).
// HOST = diese Installation gibt etwas frei, CLIENT = diese Installation nutzt etwas mit.

// Version der Schnittstelle zwischen zwei Installationen. Nur erhoehen, wenn die Gegenseite etwas Neues verstehen muss.
export const PEER_PROTOCOL = 1;
export const PEER_INVITE_PREFIX = "FP1.";
export const PEER_INVITE_HOURS = 24;
export const MAX_PEER_PERSONS = 20;

export const peerDirectionSchema = z.enum(["HOST", "CLIENT"]);
export type PeerDirection = z.infer<typeof peerDirectionSchema>;

export const peerNameSchema = z.string().trim().min(1).max(40);

// Unverschluesselt (http) nur im privaten Netz: eigene Adressbereiche, Tailscale (100.64.0.0/10) und der eigene Rechner.
export function isPrivateHost(hostname: string): boolean {
  if (hostname === "localhost") {
    return true;
  }
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }
  const [first = -1, second = -1] = parts;
  return (
    first === 10 ||
    first === 127 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first === 100 && second >= 64 && second <= 127)
  );
}

// Die Adresse einer Installation: nur Schema, Rechnername und Port, ohne Zugangsdaten und Pfad. Liefert die bereinigte Form oder null.
export function normalizePeerUrl(value: string): string | null {
  const match = /^(https?):\/\/([A-Za-z0-9.-]+)(?::(\d{1,5}))?\/?$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const [, scheme = "", rawHost = "", port] = match;
  const host = rawHost.toLowerCase();
  if (port !== undefined && (Number(port) < 1 || Number(port) > 65_535)) {
    return null;
  }
  if (scheme === "http" && !isPrivateHost(host)) {
    return null;
  }
  const suffix = port === undefined ? "" : `:${port}`;
  return `${scheme}://${host}${suffix}`;
}

export const peerUrlSchema = z
  .string()
  .max(200)
  .transform((value, context) => {
    const normalized = normalizePeerUrl(value);
    if (normalized === null) {
      context.addIssue({ code: "custom", message: "Die Adresse muss mit https:// beginnen (http:// nur im privaten Netz) und darf keinen Pfad enthalten." });
      return z.NEVER;
    }
    return normalized;
  });

export const createPeerInviteInputSchema = z.object({ name: peerNameSchema, publicUrl: peerUrlSchema }).strict();
export type CreatePeerInviteInput = z.infer<typeof createPeerInviteInputSchema>;

export const joinPeerInputSchema = z.object({ code: z.string().trim().min(10).max(1000), name: peerNameSchema }).strict();
export type JoinPeerInput = z.infer<typeof joinPeerInputSchema>;

export const updatePeerConnectionInputSchema = z
  .object({ name: peerNameSchema, enabled: z.boolean(), baseUrl: peerUrlSchema })
  .partial()
  .strict();
export type UpdatePeerConnectionInput = z.infer<typeof updatePeerConnectionInputSchema>;

export const setPeerUsersInputSchema = z.object({ userIds: z.array(z.string().uuid()).max(MAX_PEER_PERSONS) }).strict();

export const peerInventoryRoleSchema = z.enum(["VIEWER", "EDITOR"]);
export type PeerInventoryRole = z.infer<typeof peerInventoryRoleSchema>;

const peerFlagsShape = {
  printers: z.boolean(),
  camera: z.boolean(),
  light: z.boolean(),
  filamentOrder: z.boolean(),
  filamentOrderManage: z.boolean(),
  sizzleOrder: z.boolean()
};

export const peerGrantsInputSchema = z
  .object({
    inventories: z.array(z.object({ inventoryId: z.string().uuid(), role: peerInventoryRoleSchema }).strict()).max(100),
    ...peerFlagsShape,
    accountUserId: z.string().uuid().nullable()
  })
  .strict();
export type PeerGrantsInput = z.infer<typeof peerGrantsInputSchema>;

export const peerPersonViewSchema = z.object({
  id: z.string().uuid(),
  remoteName: z.string(),
  guestName: z.string(),
  active: z.boolean(),
  inventories: z.array(z.object({ inventoryId: z.string().uuid(), role: peerInventoryRoleSchema })),
  ...peerFlagsShape,
  accountUserId: z.string().uuid().nullable()
});
export type PeerPersonView = z.infer<typeof peerPersonViewSchema>;

export const peerConnectionViewSchema = z.object({
  id: z.string().uuid(),
  direction: peerDirectionSchema,
  name: z.string(),
  baseUrl: z.string().nullable(),
  enabled: z.boolean(),
  // HOST: Einladung noch nicht eingeloest (dann mit Ablaufzeit)
  pending: z.boolean(),
  inviteExpiresAt: z.coerce.date().nullable(),
  lastSeenAt: z.coerce.date().nullable(),
  peerVersion: z.string().nullable(),
  // CLIENT: eigene Konten mit Zugriff
  userIds: z.array(z.string().uuid()),
  // HOST: Personen der Gegenstelle mit ihren Freigaben
  persons: z.array(peerPersonViewSchema)
});
export type PeerConnectionView = z.infer<typeof peerConnectionViewSchema>;

// Zwischen den Installationen

export const pairRequestSchema = z
  .object({ code: z.string().min(20).max(200), version: z.string().max(20), protocol: z.number().int().positive() })
  .strict();
export const pairResponseSchema = z.object({
  token: z.string().min(20).max(200),
  version: z.string().max(20),
  protocol: z.number().int().positive()
});

export const peerPersonsRequestSchema = z
  .object({ persons: z.array(z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(60) }).strict()).max(MAX_PEER_PERSONS) })
  .strict();

// Was die eigene Person beim Gastgeber darf; userId ist die Kennung, unter der ihre Wuensche dort stehen.
export const peerMeSchema = z.object({ userId: z.string().uuid(), name: z.string(), ...peerFlagsShape });
export type PeerMe = z.infer<typeof peerMeSchema>;

// Eine Verbindung aus Sicht einer Person, die sie benutzen darf (fuer Lager-Umschalter und Sammelbestellung).
export const remoteSourceSchema = z.object({
  connectionId: z.string().uuid(),
  name: z.string(),
  available: z.boolean(),
  message: z.string().nullable(),
  me: peerMeSchema.nullable(),
  inventories: z.array(inventorySchema)
});
export type RemoteSource = z.infer<typeof remoteSourceSchema>;
