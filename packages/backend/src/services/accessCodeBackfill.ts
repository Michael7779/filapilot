import { prisma } from "../prisma.js";
import { logger } from "../logger.js";
import { ACCESS_CODE_PREFIX, protectAccessCode } from "../lib/printerSecret.js";

function needsProtection(value: string | null): value is string {
  return value !== null && !value.startsWith(ACCESS_CODE_PREFIX);
}

// Verschluesselt Zugriffscodes, die noch lesbar gespeichert sind (frueherer Stand oder eine eingespielte aeltere Sicherung).
// Wiederholbar ohne Wirkung; laeuft beim Start und nach einer Wiederherstellung.
export async function ensureAccessCodesEncrypted(): Promise<void> {
  const printers = await prisma.printer.findMany({ select: { id: true, accessCode: true, cameraAccessCode: true } });
  let count = 0;
  for (const { id, accessCode, cameraAccessCode } of printers) {
    const data = {
      ...(needsProtection(accessCode) ? { accessCode: protectAccessCode(accessCode) } : {}),
      ...(needsProtection(cameraAccessCode) ? { cameraAccessCode: protectAccessCode(cameraAccessCode) } : {})
    };
    if (Object.keys(data).length > 0) {
      await prisma.printer.update({ where: { id }, data });
      count += 1;
    }
  }
  if (count > 0) {
    logger.info("Zugriffscodes der Drucker verschluesselt gespeichert", { count });
  }
}
