import { logger } from "../logger.js";
import { decryptSecret, encryptSecret } from "./secretCrypto.js";

// Kennzeichnet verschluesselt gespeicherte Werte; alles andere ist ein Klartext-Wert aus einer frueheren Version.
export const ACCESS_CODE_PREFIX = "enc:v1:";

export function protectAccessCode(plain: string | null): string | null {
  return plain === null ? null : `${ACCESS_CODE_PREFIX}${encryptSecret(plain)}`;
}

// null, wenn kein Code da ist oder er sich nicht lesen laesst (z.B. nach einem Umzug auf einen Server mit anderem SESSION_SECRET:
// dann den Code am Drucker ablesen und neu eintragen).
export function revealAccessCode(stored: string | null): string | null {
  if (stored === null || !stored.startsWith(ACCESS_CODE_PREFIX)) {
    return stored;
  }
  try {
    return decryptSecret(stored.slice(ACCESS_CODE_PREFIX.length));
  } catch (err) {
    logger.warn("Access-Code eines Druckers ist nicht lesbar - bitte neu eintragen.", { error: err instanceof Error ? err.message : err });
    return null;
  }
}
