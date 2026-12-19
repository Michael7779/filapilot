import { Prisma } from "@prisma/client";

// Am Fehlercode erkennen, nicht am Text: die Meldungen aendern sich zwischen Prisma-Versionen.
function hasCode(err: unknown, code: string): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === code;
}

// Der zu aendernde bzw. zu loeschende Datensatz gibt es nicht (mehr).
export function isRecordNotFound(err: unknown): boolean {
  return hasCode(err, "P2025");
}

export function isUniqueViolation(err: unknown): boolean {
  return hasCode(err, "P2002");
}
