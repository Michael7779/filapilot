import { crc32, deflateRawSync } from "node:zlib";

export interface ZipFixtureEntry {
  name: string;
  content: string;
  // Falsche Groessenangabe im Inhaltsverzeichnis (fuer den Test gegen Zip-Bomben)
  claimedSize?: number;
}

export interface ZipFixtureOptions {
  stored?: boolean;
  zip64?: boolean;
}

const MAX_32 = 0xffffffff;

function record(size: number, fill: (view: DataView) => void): Uint8Array {
  const bytes = new Uint8Array(size);
  fill(new DataView(bytes.buffer));
  return bytes;
}

// Kleines ZIP-Archiv fuer die Tests: lokale Kopfzeilen, Inhaltsverzeichnis und Endeintrag (auf Wunsch in der ZIP64-Form).
export function buildZip(entries: readonly ZipFixtureEntry[], options: ZipFixtureOptions = {}): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name);
    const raw = new TextEncoder().encode(entry.content);
    const data = options.stored ? raw : new Uint8Array(deflateRawSync(raw));
    const size = entry.claimedSize ?? raw.length;
    const method = options.stored ? 0 : 8;
    const local = record(30, (view) => {
      view.setUint32(0, 0x04034b50, true);
      view.setUint16(8, method, true);
      view.setUint32(14, crc32(raw), true);
      view.setUint32(18, data.length, true);
      view.setUint32(22, size, true);
      view.setUint16(26, name.length, true);
    });
    const extra = options.zip64
      ? record(28, (view) => {
          view.setUint16(0, 1, true);
          view.setUint16(2, 24, true);
          view.setBigUint64(4, BigInt(size), true);
          view.setBigUint64(12, BigInt(data.length), true);
          view.setBigUint64(20, BigInt(offset), true);
        })
      : new Uint8Array(0);
    directory.push(
      record(46, (view) => {
        view.setUint32(0, 0x02014b50, true);
        view.setUint16(10, method, true);
        view.setUint32(16, crc32(raw), true);
        view.setUint32(20, options.zip64 ? MAX_32 : data.length, true);
        view.setUint32(24, options.zip64 ? MAX_32 : size, true);
        view.setUint16(28, name.length, true);
        view.setUint16(30, extra.length, true);
        view.setUint32(42, options.zip64 ? MAX_32 : offset, true);
      }),
      name,
      extra
    );
    parts.push(local, name, data);
    offset += local.length + name.length + data.length;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const tail: Uint8Array[] = [];
  if (options.zip64) {
    tail.push(
      record(56, (view) => {
        view.setUint32(0, 0x06064b50, true);
        view.setBigUint64(4, 44n, true);
        view.setBigUint64(32, BigInt(entries.length), true);
        view.setBigUint64(40, BigInt(directorySize), true);
        view.setBigUint64(48, BigInt(offset), true);
      }),
      record(20, (view) => {
        view.setUint32(0, 0x07064b50, true);
        view.setBigUint64(8, BigInt(offset + directorySize), true);
      })
    );
  }
  tail.push(
    record(22, (view) => {
      view.setUint32(0, 0x06054b50, true);
      view.setUint16(10, options.zip64 ? 0xffff : entries.length, true);
      view.setUint32(12, options.zip64 ? MAX_32 : directorySize, true);
      view.setUint32(16, options.zip64 ? MAX_32 : offset, true);
    })
  );
  const all = [...parts, ...directory, ...tail];
  const result = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of all) {
    result.set(part, position);
    position += part.length;
  }
  return result;
}
