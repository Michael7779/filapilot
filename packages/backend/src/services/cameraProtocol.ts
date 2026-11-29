// Kamera der P1-/A1-Drucker auf Port 6000 (TLS). Nicht von Bambu dokumentiert, aus Community-Projekten: 80 Byte
// Anmeldung, danach je Bild ein 16-Byte-Kopf (die ersten 4 Byte = Laenge) und das JPEG.
const AUTH_BYTES = 80;
const HEADER_BYTES = 16;
const MAX_FRAME_BYTES = 5_000_000;

export function buildAuthPacket(accessCode: string): Buffer {
  const packet = Buffer.alloc(AUTH_BYTES);
  packet.writeUInt32LE(0x40, 0);
  packet.writeUInt32LE(0x3000, 4);
  packet.write("bblp", 16, 32, "ascii");
  packet.write(accessCode, 48, 32, "ascii");
  return packet;
}

function isJpeg(frame: Buffer): boolean {
  return frame[0] === 0xff && frame[1] === 0xd8 && frame.at(-2) === 0xff && frame.at(-1) === 0xd9;
}

// Setzt die Bilder aus den Datenstuecken zusammen. Liefert false, wenn der Strom nicht dem erwarteten Format folgt.
export function createFrameReader(onFrame: (frame: Buffer) => void): (chunk: Buffer) => boolean {
  let pending = Buffer.alloc(0);
  return (chunk) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= HEADER_BYTES) {
      const size = pending.readUInt32LE(0);
      if (size < 4 || size > MAX_FRAME_BYTES) {
        return false;
      }
      if (pending.length < HEADER_BYTES + size) {
        break;
      }
      const frame = pending.subarray(HEADER_BYTES, HEADER_BYTES + size);
      if (isJpeg(frame)) {
        onFrame(Buffer.from(frame));
      }
      pending = pending.subarray(HEADER_BYTES + size);
    }
    return true;
  };
}
