import { connect } from "node:tls";
import { logger } from "../logger.js";
import { buildAuthPacket, createFrameReader } from "./cameraProtocol.js";

// Eine Kameraverbindung je Drucker, geteilt von allen Zuschauern (der Drucker erlaubt nur wenige). Sie entsteht beim
// ersten Abruf und endet, wenn eine Weile niemand mehr fragt. Im Speicher liegt nur das letzte Bild.
//
// Threat-Model: siehe routes/printerCamera.ts. Access Code und Bilder kommen nie ins Protokoll.

const CAMERA_PORT = 6000;
// So lange ohne neues Bild gilt die Verbindung als tot.
const STALL_MS = 15_000;
// So lange ohne Abruf, dann wird getrennt.
const IDLE_MS = 20_000;
// Nach einem Fehlschlag nicht sofort wieder anklopfen.
const FAILURE_HOLD_MS = 5000;

export type CameraFailure = "unreachable" | "rejected" | "noImage" | "format";

export class CameraError extends Error {
  constructor(public readonly kind: CameraFailure) {
    super(`Kamera: ${kind}`);
    this.name = "CameraError";
  }
}

export interface CameraTarget {
  printerId: string;
  host: string;
  accessCode: string;
}

export interface CameraSocket {
  write(data: Buffer): unknown;
  on(event: "data", listener: (chunk: Buffer) => void): unknown;
  on(event: "error", listener: (err: Error) => void): unknown;
  on(event: "close", listener: () => void): unknown;
  destroy(): unknown;
}

export type CameraConnector = (host: string, onConnect: () => void) => CameraSocket;

const connectToPrinter: CameraConnector = (host, onConnect) =>
  // Der Drucker hat ein selbst ausgestelltes Zertifikat (wie bei MQTT, bambuLocalConnector.ts); die Adresse ist auf das
  // Heimnetz bzw. die vom Besitzer eingetragene Drucker-Adresse beschraenkt.
  connect({ host, port: CAMERA_PORT, rejectUnauthorized: false }, onConnect);

let connector = connectToPrinter;

export function setCameraConnectorForTests(fake: CameraConnector | null): void {
  connector = fake ?? connectToPrinter;
}

interface Waiter {
  resolve: (frame: Buffer) => void;
  reject: (err: CameraError) => void;
}

interface Session {
  key: string;
  socket: CameraSocket;
  connected: boolean;
  frame: Buffer | null;
  waiters: Waiter[];
  stallTimer?: ReturnType<typeof setTimeout>;
  idleTimer?: ReturnType<typeof setTimeout>;
}

const sessions = new Map<string, Session>();
const failures = new Map<string, { key: string; kind: CameraFailure; timer: ReturnType<typeof setTimeout> }>();

function later(run: () => void, delayMs: number): ReturnType<typeof setTimeout> {
  const timer = setTimeout(run, delayMs);
  timer.unref?.();
  return timer;
}

// Beendet die Verbindung; wartende Abrufe bekommen den Grund. Spaete Ereignisse der alten Verbindung zaehlen nicht mehr.
function end(printerId: string, session: Session, kind: CameraFailure): void {
  if (sessions.get(printerId) !== session) {
    return;
  }
  sessions.delete(printerId);
  clearTimeout(session.stallTimer);
  clearTimeout(session.idleTimer);
  session.socket.destroy();
  for (const waiter of session.waiters.splice(0)) {
    waiter.reject(new CameraError(kind));
  }
}

function fail(printerId: string, session: Session, kind: CameraFailure): void {
  if (sessions.get(printerId) !== session) {
    return;
  }
  // Lief schon ein Bild, ist es ein gewoehnlicher Abriss: beim naechsten Abruf sofort neu verbinden.
  if (!session.frame) {
    logger.warn("Kamerabild nicht verfuegbar", { printerId, kind });
    failures.set(printerId, { key: session.key, kind, timer: later(() => failures.delete(printerId), FAILURE_HOLD_MS) });
  }
  end(printerId, session, kind);
}

function open(target: CameraTarget, key: string): Session {
  const { printerId } = target;
  // Die Rueckmeldung "verbunden" kommt immer erst spaeter, dann gibt es die Sitzung.
  const socket = connector(target.host, () => {
    session.connected = true;
    socket.write(buildAuthPacket(target.accessCode));
  });
  const session: Session = { key, socket, connected: false, frame: null, waiters: [] };
  const watchForStall = (): void => {
    clearTimeout(session.stallTimer);
    session.stallTimer = later(() => fail(printerId, session, session.connected ? "noImage" : "unreachable"), STALL_MS);
  };
  const read = createFrameReader((frame) => {
    session.frame = frame;
    watchForStall();
    for (const waiter of session.waiters.splice(0)) {
      waiter.resolve(frame);
    }
  });
  socket.on("data", (chunk) => {
    if (!read(chunk)) {
      fail(printerId, session, "format");
    }
  });
  const lost = (): void => fail(printerId, session, session.connected ? "rejected" : "unreachable");
  socket.on("error", lost);
  socket.on("close", lost);
  sessions.set(printerId, session);
  watchForStall();
  return session;
}

// Das juengste Bild des Druckers (beim ersten Abruf: auf das erste warten).
export function getCameraFrame(target: CameraTarget): Promise<Buffer> {
  const { printerId } = target;
  const key = JSON.stringify([target.host, target.accessCode]);
  const failure = failures.get(printerId);
  if (failure?.key === key) {
    return Promise.reject(new CameraError(failure.kind));
  }
  let session = sessions.get(printerId);
  if (session && session.key !== key) {
    end(printerId, session, "noImage");
    session = undefined;
  }
  const current = session ?? open(target, key);
  clearTimeout(current.idleTimer);
  current.idleTimer = later(() => end(printerId, current, "noImage"), IDLE_MS);
  if (current.frame) {
    return Promise.resolve(current.frame);
  }
  return new Promise((resolve, reject) => current.waiters.push({ resolve, reject }));
}

export function closeCamera(printerId: string): void {
  const session = sessions.get(printerId);
  if (session) {
    end(printerId, session, "noImage");
  }
  clearTimeout(failures.get(printerId)?.timer);
  failures.delete(printerId);
}

export function closeAllCameras(): void {
  for (const printerId of new Set([...sessions.keys(), ...failures.keys()])) {
    closeCamera(printerId);
  }
}
