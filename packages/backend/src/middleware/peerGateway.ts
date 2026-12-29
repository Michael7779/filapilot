import type { NextFunction, Request, Response } from "express";
import type { PeerPerson } from "@prisma/client";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { AppError, sendData } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { peerNeedFor, type PeerNeed } from "../services/peerAllowlist.js";
import { authenticatePeer } from "../services/peerConnectionService.js";
import { toPeerMe } from "../services/peerPersonService.js";

declare module "express-serve-static-core" {
  interface Request {
    // Gesetzt, wenn der Aufruf im Namen einer Person aus einer verbundenen Installation kommt
    peer?: PeerPerson;
  }
}

const PREFIX = "/api/peer/v1/as/";
const idSchema = z.string().uuid();

// Eigene Begrenzung je Verbindung: alle Personen einer Installation kommen von derselben Adresse.
const perConnectionLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: process.env.NODE_ENV === "test" ? 100_000 : 1200,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.peer?.connectionId ?? "unbekannt"
});

async function hasGrant(person: PeerPerson, need: PeerNeed): Promise<boolean> {
  if (need === "none") {
    return true;
  }
  if (need === "filamentOrder" || need === "sizzleOrder") {
    return person[need];
  }
  if ((need === "printers" && !person.printers) || (need === "camera" && !person.camera) || (need === "light" && !person.light)) {
    return false;
  }
  const inventories = await prisma.inventoryMember.count({ where: { userId: person.userId } });
  return inventories > 0 || (need === "catalog" && person.filamentOrder);
}

interface PeerCall {
  person: PeerPerson;
  path: string;
  query: string;
}

async function identify(req: Request): Promise<PeerCall> {
  const connection = await authenticatePeer(req.headers.authorization);
  if (!connection) {
    throw new AppError("UNAUTHORIZED", "Ungültiger oder widerrufener Verbindungsschlüssel.");
  }
  const [rawPath = "", ...query] = req.url.slice(PREFIX.length).split("?");
  const slash = rawPath.indexOf("/");
  const remoteUserId = idSchema.safeParse(rawPath.slice(0, slash < 0 ? rawPath.length : slash));
  const person = remoteUserId.success
    ? await prisma.peerPerson.findUnique({ where: { connectionId_remoteUserId: { connectionId: connection.id, remoteUserId: remoteUserId.data } } })
    : null;
  if (!person?.active) {
    throw new AppError("FORBIDDEN", "Für diese Person ist nichts freigegeben.");
  }
  return { person, path: slash < 0 ? "/" : rawPath.slice(slash), query: query.length > 0 ? `?${query.join("?")}` : "" };
}

async function admit(req: Request, res: Response, next: NextFunction): Promise<void> {
  const { person, path, query } = await identify(req);
  const guest = await prisma.user.findUniqueOrThrow({ where: { id: person.userId } });
  if (path === "/me" && req.method === "GET") {
    sendData(res, toPeerMe(person, guest.username));
    return;
  }
  const need = peerNeedFor(req.method, path);
  if (need === null) {
    throw new AppError("NOT_FOUND", "Das gibt es über eine Verbindung nicht.");
  }
  if (!(await hasGrant(person, need))) {
    throw new AppError("FORBIDDEN", "Dafür fehlt die Freigabe.");
  }
  req.peer = person;
  req.user = guest;
  // Ab hier laufen dieselben Routen wie fuer eigene Konten, mit dem Gastkonto als angemeldeter Person.
  req.url = `/api${path}${query}`;
  perConnectionLimiter(req, res, next);
}

// Threat-Model: Fremde aus dem Internet (erratene oder abgegriffene Schluessel) und eine verbundene Installation, die mehr will als
// freigegeben ist. Erzwungen: Schluessel nur als Pruefsumme gespeichert und je Aufruf geprueft (Widerruf wirkt sofort), Sitzungs-
// Cookies zaehlen hier nicht, nur ausdruecklich erlaubte Routen (peerAllowlist.ts), die Freigabe je Person und zusaetzlich die
// Lager-Rollen der Route. Negativ-Tests: tests/security/peerConnection.test.ts.
export function peerGateway(req: Request, res: Response, next: NextFunction): void {
  if (!req.url.startsWith(PREFIX)) {
    next();
    return;
  }
  admit(req, res, next).catch(next);
}
