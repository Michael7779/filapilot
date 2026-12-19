import { prisma } from "../prisma.js";
import { logger } from "../logger.js";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

// Abgelaufene Anmeldungen gelten ohnehin nicht mehr - sie wuerden sich nur ansammeln.
export async function deleteExpiredSessions(): Promise<number> {
  const { count } = await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return count;
}

let timer: NodeJS.Timeout | undefined;

// Wird beim Start aufgerufen; wiederholt sich der Start, bleibt es bei einem einzigen Zeitgeber.
export function startSessionCleanup(): void {
  if (timer) {
    return;
  }
  const run = () => {
    deleteExpiredSessions().catch((err: unknown) => logger.error("Abgelaufene Anmeldungen konnten nicht geloescht werden", { err }));
  };
  run();
  timer = setInterval(run, ONE_DAY_MS);
  timer.unref();
}
