/* global process, URL */
// Wird vor jeder Testdatei geladen (tests/run.mjs): gibt jedem gleichzeitig laufenden Testprozess eine eigene Datenbank und
// eigene Ordner, damit sich parallele Dateien nicht gegenseitig die Daten loeschen.

export function workerDatabaseUrl(databaseUrl, workerId) {
  const url = new URL(databaseUrl);
  url.pathname = `${url.pathname}_w${workerId}`;
  // Mehrere Prozesse teilen sich die Verbindungen des Servers (Standard waeren rund 17 je Prozess).
  url.searchParams.set("connection_limit", "8");
  return url.toString();
}

const workerId = process.env.NODE_TEST_WORKER_ID;
if (process.env.FP_TEST_PARALLEL === "1" && workerId && process.env.DATABASE_URL) {
  process.env.DATABASE_URL = workerDatabaseUrl(process.env.DATABASE_URL, workerId);
  process.env.BACKUP_FOLDER_PATH = `${process.env.BACKUP_FOLDER_PATH ?? "/data/backups"}-w${workerId}`;
  process.env.UPLOADS_FOLDER_PATH = `${process.env.UPLOADS_FOLDER_PATH ?? "/data/uploads"}-w${workerId}`;
  await emptyDatabase();
}

// Jede Testdatei beginnt mit leeren Tabellen - sonst haengt ihr Ergebnis davon ab, welche Datei vorher im selben Prozessplatz
// lief. Betrifft nur die eigene Testdatenbank "..._w<n>".
async function emptyDatabase() {
  const { PrismaClient } = await import("@prisma/client");
  const database = new PrismaClient();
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
