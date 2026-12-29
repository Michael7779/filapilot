import { logger } from "../logger.js";
import { prisma } from "../prisma.js";

// Alle Verbindungen zu anderen Installationen anhalten (nach dem Wiederherstellen einer Sicherung).
export async function pauseConnections(): Promise<void> {
  try {
    await prisma.peerConnection.updateMany({ data: { enabled: false } });
  } catch (err) {
    logger.error("Verbindungen konnten nach der Wiederherstellung nicht angehalten werden", { err });
  }
}
