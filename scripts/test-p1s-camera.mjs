// Prueft, ob ein Bambu P1S/P1P/A1 im Heimnetz ein Kamerabild herausgibt, und speichert ein einzelnes Bild.
// Aufruf:  node scripts/test-p1s-camera.mjs <IP-Adresse des Druckers>
// Der Access Code wird verdeckt abgefragt, nur an den Drucker geschickt und nirgends gespeichert oder ausgegeben.
// Protokoll (nicht von Bambu dokumentiert, aus Community-Projekten): TLS auf Port 6000, 80 Byte Anmeldung, dann je Bild
// ein 16-Byte-Kopf mit der Laenge und das JPEG.
/* global process, Buffer, setTimeout, clearTimeout */
import { writeFile } from "node:fs/promises";
import { connect } from "node:tls";
import { createInterface } from "node:readline";

const TIMEOUT_MS = 20_000;
const MAX_FRAME_BYTES = 5_000_000;
const [host, portArgument] = process.argv.slice(2);
const port = Number(portArgument ?? 6000);

const say = (text) => process.stdout.write(`${text}\n`);

function askHidden(question) {
  if (process.env.BAMBU_ACCESS_CODE) {
    return Promise.resolve(process.env.BAMBU_ACCESS_CODE);
  }
  const reader = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    reader.question(question, (answer) => {
      reader.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
    // Eingabe nicht anzeigen
    reader._writeToOutput = () => undefined;
  });
}

function authPacket(accessCode) {
  const packet = Buffer.alloc(80);
  packet.writeUInt32LE(0x40, 0);
  packet.writeUInt32LE(0x3000, 4);
  packet.write("bblp", 16, 32, "ascii");
  packet.write(accessCode, 48, 32, "ascii");
  return packet;
}

function fetchFrame(accessCode) {
  return new Promise((resolve, reject) => {
    let received = Buffer.alloc(0);
    let connected = false;
    // Der Drucker hat ein selbst ausgestelltes Zertifikat - es wird nur fuer diesen Test im Heimnetz nicht geprueft.
    const socket = connect({ host, port, rejectUnauthorized: false }, () => {
      connected = true;
      say("Verbindung steht, sende Anmeldung ...");
      socket.write(authPacket(accessCode));
    });
    const fail = (reason) => {
      socket.destroy();
      reject(new Error(reason));
    };
    const timer = setTimeout(() => fail(connected ? "keinBild" : "nichtErreichbar"), TIMEOUT_MS);
    socket.on("data", (chunk) => {
      received = Buffer.concat([received, chunk]);
      if (received.length < 16) {
        return;
      }
      const size = received.readUInt32LE(0);
      if (size < 4 || size > MAX_FRAME_BYTES) {
        clearTimeout(timer);
        fail("unbekanntesFormat");
      } else if (received.length >= 16 + size) {
        clearTimeout(timer);
        socket.destroy();
        resolve(received.subarray(16, 16 + size));
      }
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(connected ? "abgewiesen" : `nichtErreichbar (${err.code ?? err.message})`));
    });
    socket.on("close", () => {
      clearTimeout(timer);
      reject(new Error(connected ? "abgewiesen" : "nichtErreichbar"));
    });
  });
}

const HINTS = {
  nichtErreichbar: "Der Drucker nimmt auf Port 6000 keine Verbindung an. IP-Adresse pruefen; der PC muss im selben Netz sein.",
  abgewiesen: "Verbunden, aber der Drucker hat die Verbindung beendet: Access Code falsch, oder die Kamera ist so nicht freigegeben.",
  keinBild: "Verbunden und angemeldet, aber es kam kein Bild.",
  unbekanntesFormat: "Der Drucker antwortet in einem unbekannten Format."
};

if (!host || !Number.isInteger(port)) {
  say("Aufruf: node scripts/test-p1s-camera.mjs <IP-Adresse des Druckers>");
  process.exit(2);
}

const accessCode = await askHidden("Access Code (Eingabe bleibt unsichtbar): ");
try {
  const frame = await fetchFrame(accessCode);
  if (frame[0] !== 0xff || frame[1] !== 0xd8) {
    throw new Error("unbekanntesFormat");
  }
  await writeFile("p1s-kamera-test.jpg", frame);
  say(`ERFOLG: Bild empfangen (${Math.round(frame.length / 1024)} KB) und als p1s-kamera-test.jpg gespeichert.`);
} catch (err) {
  const reason = err.message.split(" ")[0];
  say(`KEIN BILD: ${HINTS[reason] ?? err.message}`);
  say(`Grund (fuer die Rueckmeldung): ${err.message}`);
  process.exitCode = 1;
}
