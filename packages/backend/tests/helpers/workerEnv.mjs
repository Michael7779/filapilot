/* global process, URL */
import { tmpdir } from "node:os";
import { join } from "node:path";
// Wird vor jeder Testdatei geladen (tests/run.mjs): gibt jedem gleichzeitig laufenden Testprozess eine eigene Datenbank und
// eigene Ordner, damit sich parallele Dateien nicht gegenseitig die Daten loeschen.

// Sicherungen, Uploads und Log der Tests liegen im Temp-Ordner des Systems (unter Windows sonst "C:\data"), je Prozess getrennt.
// Der Ordner wird zu Beginn jedes Testlaufs von tests/run.mjs geleert.
export const TEST_FILES_ROOT = join(tmpdir(), "filapilot-test");

export function workerDatabaseUrl(databaseUrl, workerId) {
  const url = new URL(databaseUrl);
  url.pathname = `${url.pathname}_w${workerId}`;
  // Mehrere Prozesse teilen sich die Verbindungen des Servers (Standard waeren rund 17 je Prozess).
  url.searchParams.set("connection_limit", "8");
  return url.toString();
}

const workerId = process.env.NODE_TEST_WORKER_ID;
if (process.env.NODE_ENV === "test") {
  const suffix = `w${workerId ?? "0"}`;
  process.env.BACKUP_FOLDER_PATH = join(TEST_FILES_ROOT, `backups-${suffix}`);
  process.env.UPLOADS_FOLDER_PATH = join(TEST_FILES_ROOT, `uploads-${suffix}`);
  process.env.LOG_FILE_PATH = join(TEST_FILES_ROOT, `logs-${suffix}`, "filapilot.log");
}
if (process.env.FP_TEST_PARALLEL === "1" && workerId && process.env.DATABASE_URL) {
  process.env.DATABASE_URL = workerDatabaseUrl(process.env.DATABASE_URL, workerId);
  await emptyDatabase();
}

// Jede Testdatei beginnt mit leeren Tabellen - sonst haengt ihr Ergebnis davon ab, welche Datei vorher im selben Prozessplatz
// lief. Betrifft nur die eigene Testdatenbank "..._w<n>".
async function emptyDatabase() {
  const { createPrismaClient } = await import("../../src/prismaClient.js");
  const database = createPrismaClient(process.env.DATABASE_URL);
  try {
    const tables = await database.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
    if (tables.length > 0) {
      const names = tables.map(({ tablename }) => `"${tablename}"`).join(", ");
      await database.$executeRawUnsafe(`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await database.$disconnect();
  }
}
