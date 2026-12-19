/* global process, console, URL */
// Startet die Backend-Tests parallel, jeder Prozess mit eigener Datenbank.
// Aufruf (in packages/backend):  pnpm test            alle Tests
//                                pnpm test <Dateien>  nur diese
// Anzahl gleichzeitiger Prozesse: Umgebungsvariable TEST_WORKERS (Standard: bis zu 6, je nach Rechner).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import { rm } from "node:fs/promises";
import { TEST_FILES_ROOT, workerDatabaseUrl } from "./helpers/workerEnv.mjs";

const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
const databaseUrl = process.env.DATABASE_URL;

// Die Testdatenbanken werden ueberschrieben - deshalb nie etwas anderes als eine Datenbank auf diesem Rechner anfassen.
if (!databaseUrl || !["localhost", "127.0.0.1"].includes(new URL(databaseUrl).hostname)) {
  console.error("Abbruch: DATABASE_URL (.env.test) muss auf eine Datenbank auf diesem Rechner zeigen.");
  process.exit(2);
}

// Dateien der letzten Laeufe (Uploads, Sicherungen, Log) wegraeumen: der Ordner liegt fest im Temp-Ordner des Systems.
await rm(TEST_FILES_ROOT, { recursive: true, force: true });

const workers = Number(process.env.TEST_WORKERS) || Math.max(1, Math.min(6, availableParallelism() - 2));

function run(args, { env = process.env, input, quiet = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { env, stdio: [input ? "pipe" : "ignore", quiet ? "pipe" : "inherit", quiet ? "pipe" : "inherit"] });
    let output = "";
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    if (input) {
      child.stdin.end(input);
    }
    child.on("close", (code) => resolve({ code: code ?? 1, output }));
  });
}

// Schema in die Datenbank eines Prozesses bringen (legt sie bei Bedarf an) und Schreiben ohne Warten auf die Platte:
// fuer Wegwerfdaten unnoetig.
async function prepare(workerId) {
  const url = workerDatabaseUrl(databaseUrl, workerId);
  const name = new URL(url).pathname.slice(1);
  const env = { ...process.env, DATABASE_URL: url };
  // Bewusst ohne Freigabe fuer Datenverlust: passt eine alte Testdatenbank nicht mehr zum Schema, bricht der Lauf ab, statt
  // etwas zu loeschen (dann die Testdatenbanken "..._w<n>" von Hand neu anlegen).
  const pushed = await run([prismaCli, "db", "push"], { env, quiet: true });
  const tuned =
    pushed.code === 0
      ? await run([prismaCli, "db", "execute", "--stdin"], { env, quiet: true, input: `ALTER DATABASE "${name}" SET synchronous_commit = off;` })
      : pushed;
  if (tuned.code !== 0) {
    throw new Error(`Testdatenbank ${name} liess sich nicht vorbereiten:\n${tuned.output}`);
  }
}

await Promise.all(Array.from({ length: workers }, (_, index) => prepare(index + 1)));

const files = process.argv.slice(2);
const { code } = await run(
  [
    "--import",
    "tsx",
    "--import",
    "./tests/helpers/workerEnv.mjs",
    "--test",
    `--test-concurrency=${workers}`,
    "--test-timeout=60000",
    ...(files.length > 0 ? files : ["tests/**/*.test.ts"])
  ],
  { env: { ...process.env, FP_TEST_PARALLEL: "1" } }
);
process.exit(code);
