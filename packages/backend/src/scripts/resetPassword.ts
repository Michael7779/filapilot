import { prisma } from "../prisma.js";
import { logger } from "../logger.js";
import { emergencyPasswordReset } from "../services/emergencyReset.js";

// Aufruf auf dem Server: docker compose exec -T backend node dist/scripts/resetPassword.js [Benutzername]
async function main(): Promise<void> {
  const { username, password } = await emergencyPasswordReset(process.argv[2]);
  // Bewusst console.log statt Logger: das Passwort gehoert auf die Konsole des Ausfuehrenden, nie in eine Protokolldatei.
  console.log(`
Neues Start-Passwort gesetzt.

  Benutzername: ${username}
  Start-Passwort: ${password}

Beim naechsten Anmelden muss ein eigenes Passwort vergeben werden.
`);
}

main()
  .catch((err: unknown) => {
    logger.error("Passwort konnte nicht zurueckgesetzt werden", { error: err instanceof Error ? err.message : err });
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
