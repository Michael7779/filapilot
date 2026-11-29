// Die IP-Adressen sind Testdaten; die Verbindung ist nachgebaut, dorthin wird nichts aufgebaut.
/* eslint-disable sonarjs/no-hardcoded-ip */
import { describe, it, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { isPrivateIpv4 } from "@filapilot/shared";
import { buildAuthPacket, createFrameReader } from "../../src/services/cameraProtocol.js";
import { CameraError, closeAllCameras, getCameraFrame, setCameraConnectorForTests } from "../../src/services/bambuCamera.js";

const jpeg = (fill: number): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(20, fill), Buffer.from([0xff, 0xd9])]);

function packet(image: Buffer): Buffer {
  const header = Buffer.alloc(16);
  header.writeUInt32LE(image.length, 0);
  header.writeUInt32LE(1, 8);
  return Buffer.concat([header, image]);
}

class FakeSocket extends EventEmitter {
  written: Buffer[] = [];
  destroyed = false;
  write(data: Buffer): void {
    this.written.push(data);
  }
  destroy(): void {
    this.destroyed = true;
    this.emit("close");
  }
}

function fakePrinter(): { sockets: FakeSocket[]; hosts: string[] } {
  const state = { sockets: [] as FakeSocket[], hosts: [] as string[] };
  setCameraConnectorForTests((host, onConnect) => {
    const socket = new FakeSocket();
    state.sockets.push(socket);
    state.hosts.push(host);
    queueMicrotask(onConnect);
    return socket;
  });
  return state;
}

const target = { printerId: "p1", host: "192.168.1.50", accessCode: "12345678" };
const connected = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
const failureKind = async (promise: Promise<Buffer>): Promise<string> => {
  try {
    await promise;
    return "bild";
  } catch (err) {
    return err instanceof CameraError ? err.kind : "anderer Fehler";
  }
};

describe("Kamera-Protokoll", () => {
  it("baut die 80 Byte lange Anmeldung mit Benutzer bblp und Access Code", () => {
    const auth = buildAuthPacket("12345678");
    assert.equal(auth.length, 80);
    assert.deepEqual([auth.readUInt32LE(0), auth.readUInt32LE(4), auth.readUInt32LE(8)], [0x40, 0x3000, 0]);
    // Der Rest der Felder ist mit Nullbytes aufgefuellt.
    assert.equal(auth.subarray(16, 48).toString("ascii").split("\0")[0], "bblp");
    assert.equal(auth.subarray(48).toString("ascii").split("\0")[0], "12345678");
  });

  it("setzt Bilder aus beliebig zerteilten Datenstuecken zusammen und ueberspringt Unbrauchbares", () => {
    const frames: Buffer[] = [];
    const read = createFrameReader((frame) => frames.push(frame));
    const data = Buffer.concat([packet(jpeg(1)), packet(Buffer.alloc(8, 7)), packet(jpeg(2))]);
    for (let at = 0; at < data.length; at += 7) {
      assert.equal(read(data.subarray(at, at + 7)), true);
    }
    assert.deepEqual(frames, [jpeg(1), jpeg(2)]);
  });

  it("meldet ein unbekanntes Format bei unsinniger Laenge", () => {
    const header = Buffer.alloc(16);
    header.writeUInt32LE(50_000_000, 0);
    assert.equal(createFrameReader(() => undefined)(header), false);
  });

  it("erlaubt nur Adressen aus dem Heimnetz", () => {
    assert.deepEqual(["10.0.0.5", "172.16.1.1", "172.31.255.254", "192.168.178.50"].filter(isPrivateIpv4).length, 4);
    assert.deepEqual(["8.8.8.8", "127.0.0.1", "169.254.1.1", "172.32.0.1", "0.0.0.0", "192.168.1", "drucker.local", "::1"].filter(isPrivateIpv4), []);
  });
});

describe("Kamera-Verbindung", () => {
  afterEach(() => {
    closeAllCameras();
    setCameraConnectorForTests(null);
    mock.timers.reset();
  });

  it("meldet sich an, liefert das Bild und nutzt eine Verbindung fuer alle Zuschauer", async () => {
    const printer = fakePrinter();
    const first = getCameraFrame(target);
    const second = getCameraFrame(target);
    await connected();
    printer.sockets[0]?.emit("data", packet(jpeg(1)));
    assert.deepEqual(await Promise.all([first, second]), [jpeg(1), jpeg(1)]);
    printer.sockets[0]?.emit("data", packet(jpeg(2)));
    assert.deepEqual(await getCameraFrame(target), jpeg(2));
    assert.equal(printer.sockets.length, 1);
    assert.deepEqual(printer.sockets[0]?.written, [buildAuthPacket("12345678")]);
    assert.deepEqual(printer.hosts, ["192.168.1.50"]);
  });

  it("verbindet bei geaenderten Zugangsdaten neu und beendet die alte Verbindung", async () => {
    const printer = fakePrinter();
    const old = failureKind(getCameraFrame(target));
    await connected();
    void failureKind(getCameraFrame({ ...target, accessCode: "87654321" }));
    assert.equal(printer.sockets.length, 2);
    assert.equal(printer.sockets[0]?.destroyed, true);
    assert.equal(await old, "noImage");
  });

  it("unterscheidet nicht erreichbar und abgewiesen und fragt kurz danach nicht erneut an", async () => {
    const printer = fakePrinter();
    const unreachable = failureKind(getCameraFrame(target));
    printer.sockets[0]?.emit("error", new Error("ECONNREFUSED"));
    assert.equal(await unreachable, "unreachable");
    assert.equal(await failureKind(getCameraFrame(target)), "unreachable");
    assert.equal(printer.sockets.length, 1);

    const rejected = failureKind(getCameraFrame({ ...target, printerId: "p2" }));
    await connected();
    printer.sockets[1]?.emit("close");
    assert.equal(await rejected, "rejected");
  });

  it("gibt ohne Bild nach 15 Sekunden auf und trennt nach 20 Sekunden ohne Zuschauer", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const printer = fakePrinter();
    const silent = failureKind(getCameraFrame(target));
    await connected();
    mock.timers.tick(15_000);
    assert.equal(await silent, "noImage");
    assert.equal(printer.sockets[0]?.destroyed, true);

    const watched = getCameraFrame({ ...target, printerId: "p3" });
    await connected();
    printer.sockets[1]?.emit("data", packet(jpeg(1)));
    await watched;
    mock.timers.tick(10_000);
    printer.sockets[1]?.emit("data", packet(jpeg(2)));
    mock.timers.tick(10_000);
    assert.equal(printer.sockets[1]?.destroyed, true);
  });

  it("zeigt nach einem Abriss kein altes Bild, sondern verbindet neu", async () => {
    const printer = fakePrinter();
    const first = getCameraFrame(target);
    await connected();
    printer.sockets[0]?.emit("data", packet(jpeg(1)));
    await first;
    printer.sockets[0]?.emit("close");
    const again = getCameraFrame(target);
    await connected();
    printer.sockets[1]?.emit("data", packet(jpeg(2)));
    assert.deepEqual(await again, jpeg(2));
  });
});
