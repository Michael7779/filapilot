// Liest einzelne Textdateien aus einem ZIP-Archiv (3MF) direkt im Browser: nur das Inhaltsverzeichnis am Ende und die gesuchten
// Eintraege werden geladen, entpackt wird mit dem eingebauten DecompressionStream. Die Datei ist fremder Inhalt - jede Groesse
// ist begrenzt, und alles Unerwartete wirft einen Fehler.

const END_SIGNATURE = 0x06054b50;
const ZIP64_END_SIGNATURE = 0x06064b50;
const ZIP64_LOCATOR_SIGNATURE = 0x07064b50;
const ENTRY_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MAX_32 = 0xffffffff;
const MAX_16 = 0xffff;
const END_SEARCH_BYTES = 65_557;
const MAX_DIRECTORY_BYTES = 5_000_000;

interface ZipEntry {
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
}

export interface ZipArchive {
  // null = den Eintrag gibt es nicht
  readText: (name: string, maxBytes: number) => Promise<string | null>;
}

const fail = (): never => {
  throw new Error("zip");
};

async function view(blob: Blob, start: number, length: number): Promise<DataView> {
  if (start < 0 || length < 0 || start + length > blob.size) {
    return fail();
  }
  return new DataView(await blob.slice(start, start + length).arrayBuffer());
}

const u64 = (data: DataView, at: number): number => Number(data.getBigUint64(at, true));

function findEnd(tail: DataView): number {
  for (let at = tail.byteLength - 22; at >= 0; at -= 1) {
    if (tail.getUint32(at, true) === END_SIGNATURE) {
      return at;
    }
  }
  return fail();
}

// Lage des Inhaltsverzeichnisses; bei grossen Feldern steht sie im ZIP64-Endeintrag davor.
async function locateDirectory(blob: Blob): Promise<{ offset: number; size: number }> {
  const tailStart = Math.max(0, blob.size - END_SEARCH_BYTES);
  const tail = await view(blob, tailStart, blob.size - tailStart);
  const end = findEnd(tail);
  const size = tail.getUint32(end + 12, true);
  const offset = tail.getUint32(end + 16, true);
  if (size !== MAX_32 && offset !== MAX_32 && tail.getUint16(end + 10, true) !== MAX_16) {
    return { offset, size };
  }
  const locator = await view(blob, tailStart + end - 20, 20);
  if (locator.getUint32(0, true) !== ZIP64_LOCATOR_SIGNATURE) {
    return fail();
  }
  const record = await view(blob, u64(locator, 8), 56);
  if (record.getUint32(0, true) !== ZIP64_END_SIGNATURE) {
    return fail();
  }
  return { offset: u64(record, 48), size: u64(record, 40) };
}

// Das ZIP64-Zusatzfeld enthaelt nur die Werte, die im Eintrag selbst als "zu gross" markiert sind - in fester Reihenfolge.
function applyZip64(entry: ZipEntry, extra: DataView): void {
  let at = 0;
  while (at + 4 <= extra.byteLength) {
    const length = extra.getUint16(at + 2, true);
    if (extra.getUint16(at, true) === 1) {
      let value = at + 4;
      for (const key of ["size", "compressedSize", "offset"] as const) {
        if (entry[key] === MAX_32) {
          entry[key] = u64(extra, value);
          value += 8;
        }
      }
      return;
    }
    at += 4 + length;
  }
}

function parseDirectory(data: DataView): Map<string, ZipEntry> {
  const entries = new Map<string, ZipEntry>();
  const decoder = new TextDecoder();
  let at = 0;
  while (at + 46 <= data.byteLength && data.getUint32(at, true) === ENTRY_SIGNATURE) {
    const nameLength = data.getUint16(at + 28, true);
    const extraLength = data.getUint16(at + 30, true);
    const entry: ZipEntry = {
      method: data.getUint16(at + 10, true),
      compressedSize: data.getUint32(at + 20, true),
      size: data.getUint32(at + 24, true),
      offset: data.getUint32(at + 42, true)
    };
    const name = decoder.decode(new Uint8Array(data.buffer, data.byteOffset + at + 46, nameLength));
    applyZip64(entry, new DataView(data.buffer, data.byteOffset + at + 46 + nameLength, extraLength));
    entries.set(name.replace(/^\//, "").toLowerCase(), entry);
    at += 46 + nameLength + extraLength + data.getUint16(at + 32, true);
  }
  return entries;
}

// Entpackt hoechstens maxBytes - die Groessenangabe im Archiv allein ist keine Sicherheit.
async function inflate(compressed: Blob, maxBytes: number): Promise<Blob> {
  const reader = compressed.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks: BlobPart[] = [];
  let total = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    total += part.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return fail();
    }
    chunks.push(part.value);
  }
  return new Blob(chunks);
}

async function readEntry(blob: Blob, entry: ZipEntry, maxBytes: number): Promise<string> {
  if (entry.size > maxBytes || entry.compressedSize > maxBytes) {
    return fail();
  }
  const local = await view(blob, entry.offset, 30);
  if (local.getUint32(0, true) !== LOCAL_SIGNATURE) {
    return fail();
  }
  const start = entry.offset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
  const data = blob.slice(start, start + entry.compressedSize);
  if (entry.method === 0) {
    return data.text();
  }
  return entry.method === 8 ? (await inflate(data, maxBytes)).text() : fail();
}

export async function openZip(blob: Blob): Promise<ZipArchive> {
  const { offset, size } = await locateDirectory(blob);
  if (size > MAX_DIRECTORY_BYTES) {
    return fail();
  }
  const entries = parseDirectory(await view(blob, offset, size));
  if (entries.size === 0) {
    return fail();
  }
  return {
    readText: async (name, maxBytes) => {
      const entry = entries.get(name.toLowerCase());
      return entry ? readEntry(blob, entry, maxBytes) : null;
    }
  };
}
