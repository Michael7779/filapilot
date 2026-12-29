import crypto from "node:crypto";
import type { PeerPerson, Prisma } from "@prisma/client";
import type { PeerGrantsInput, PeerMe, PeerPersonView } from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { refreshSocketAccess } from "../socket.js";

// Die Personen einer verbundenen Installation beim Gastgeber. Jede bekommt ein Gastkonto ohne Anmeldemoeglichkeit; damit gelten
// dieselben Lager-Rollen, Pruefungen und Protokolle wie fuer eigene Konten. Die Freigaben vergibt nur der Admin des Gastgebers.

// Kein gueltiger Passwort-Hash: kein Passwort passt je dazu (zusaetzlich lehnen Anmeldung und Zuruecksetzen Gastkonten ab).
const UNUSABLE_HASH = "!";

const PERSON_INCLUDE = { user: { select: { username: true, inventoryMemberships: { select: { inventoryId: true, role: true } } } } } as const;
type PersonRow = Prisma.PeerPersonGetPayload<{ include: typeof PERSON_INCLUDE }>;

export function toPersonView(row: PersonRow): PeerPersonView {
  return {
    id: row.id,
    remoteName: row.remoteName,
    guestName: row.user.username,
    active: row.active,
    inventories: row.user.inventoryMemberships.flatMap((membership) =>
      membership.role === "OWNER" ? [] : [{ inventoryId: membership.inventoryId, role: membership.role }]
    ),
    printers: row.printers,
    camera: row.camera,
    light: row.light,
    filamentOrder: row.filamentOrder,
    filamentOrderManage: row.filamentOrderManage,
    sizzleOrder: row.sizzleOrder,
    accountUserId: row.accountUserId
  };
}

export function toPeerMe(person: PeerPerson, guestName: string): PeerMe {
  return {
    userId: person.accountUserId ?? person.userId,
    name: guestName,
    printers: person.printers,
    camera: person.camera,
    light: person.light,
    filamentOrder: person.filamentOrder,
    filamentOrderManage: person.filamentOrderManage,
    sizzleOrder: person.sizzleOrder
  };
}

export async function listPersons(connectionId: string): Promise<PeerPersonView[]> {
  const rows = await prisma.peerPerson.findMany({ where: { connectionId }, include: PERSON_INCLUDE, orderBy: { createdAt: "asc" } });
  return rows.map(toPersonView);
}

// "Anna (Werkstatt Nord)", bei Gleichnamigen mit Nummer - die Abrechnung der Sammelbestellung gruppiert nach dem Namen.
async function freeGuestName(remoteName: string, connectionName: string): Promise<string> {
  const base = `${remoteName} (${connectionName})`;
  for (let number = 1; ; number += 1) {
    const candidate = number === 1 ? base : `${base} ${number}`;
    const taken = await prisma.user.findFirst({ where: { username: { equals: candidate, mode: "insensitive" } }, select: { id: true } });
    if (!taken) {
      return candidate;
    }
  }
}

async function addPerson(connection: { id: string; name: string }, person: { id: string; name: string }): Promise<void> {
  const username = await freeGuestName(person.name, connection.name);
  await prisma.peerPerson.create({
    data: {
      connection: { connect: { id: connection.id } },
      remoteUserId: person.id,
      remoteName: person.name,
      user: {
        create: {
          username,
          email: `guest-${crypto.randomUUID()}@guest.invalid`,
          passwordHash: UNUSABLE_HASH,
          isGuest: true,
          mustChangePassword: false,
          notifyWishlistRestock: false
        }
      }
    }
  });
}

const NO_FLAGS = { printers: false, camera: false, light: false, filamentOrder: false, filamentOrderManage: false, sizzleOrder: false };

// Nimmt alle Freigaben zurueck (die Person bleibt bekannt, damit ihre Wuensche weiter ihren Namen tragen).
async function revokePerson(person: PeerPerson): Promise<void> {
  await prisma.$transaction([
    prisma.inventoryMember.deleteMany({ where: { userId: person.userId } }),
    prisma.peerPerson.update({ where: { id: person.id }, data: { ...NO_FLAGS, active: false, accountUserId: null } }),
    prisma.user.update({ where: { id: person.userId }, data: { canUseSizzle: false } })
  ]);
}

// Die Liste der Personen, die die Gegenstelle nutzen lassen will: neue anlegen, fehlende sperren. Freigaben vergibt sie damit nie.
export async function syncPersons(connection: { id: string; name: string }, persons: { id: string; name: string }[]): Promise<void> {
  const existing = await prisma.peerPerson.findMany({ where: { connectionId: connection.id } });
  const wanted = new Map(persons.map((person) => [person.id, person]));
  for (const person of existing) {
    if (!wanted.has(person.remoteUserId) && person.active) {
      await revokePerson(person);
    }
  }
  for (const person of persons) {
    const known = existing.find((entry) => entry.remoteUserId === person.id);
    if (!known) {
      await addPerson(connection, person);
    } else if (!known.active || known.remoteName !== person.name) {
      await prisma.peerPerson.update({ where: { id: known.id }, data: { active: true, remoteName: person.name } });
    }
  }
  void refreshSocketAccess();
}

async function assertGrantTargets(input: PeerGrantsInput): Promise<void> {
  const ids = [...new Set(input.inventories.map((entry) => entry.inventoryId))];
  if (ids.length !== input.inventories.length || (await prisma.inventory.count({ where: { id: { in: ids } } })) !== ids.length) {
    throw new AppError("VALIDATION_ERROR", "Unbekanntes oder doppelt genanntes Lager.");
  }
  if (input.accountUserId && !(await prisma.user.findFirst({ where: { id: input.accountUserId, isGuest: false }, select: { id: true } }))) {
    throw new AppError("VALIDATION_ERROR", "Unbekanntes Konto.");
  }
}

export async function setGrants(connectionId: string, personId: string, input: PeerGrantsInput): Promise<PeerPersonView> {
  const person = await prisma.peerPerson.findFirst({ where: { id: personId, connectionId } });
  if (!person) {
    throw new AppError("NOT_FOUND", "Person wurde nicht gefunden.");
  }
  await assertGrantTargets(input);
  const { inventories, accountUserId, ...flags } = input;
  // Kamera und Licht gehoeren zum Drucker, "mitverwalten" zur Sammelbestellung
  const effective = {
    ...flags,
    camera: flags.printers && flags.camera,
    light: flags.printers && flags.light,
    filamentOrderManage: flags.filamentOrder && flags.filamentOrderManage
  };
  await prisma.$transaction([
    prisma.inventoryMember.deleteMany({ where: { userId: person.userId } }),
    prisma.inventoryMember.createMany({
      data: inventories.map((entry) => ({ userId: person.userId, inventoryId: entry.inventoryId, role: entry.role }))
    }),
    prisma.peerPerson.update({ where: { id: person.id }, data: { ...effective, accountUserId } }),
    prisma.user.update({ where: { id: person.userId }, data: { canUseSizzle: effective.sizzleOrder } })
  ]);
  void refreshSocketAccess();
  return toPersonView(await prisma.peerPerson.findUniqueOrThrow({ where: { id: person.id }, include: PERSON_INCLUDE }));
}
