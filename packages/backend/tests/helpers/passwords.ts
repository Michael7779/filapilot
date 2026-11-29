import bcrypt from "bcryptjs";

// Nur fuer Testkonten: kleinster Rechenaufwand. Die Anmeldung wird damit ebenfalls schnell, weil bcrypt den Aufwand aus dem
// gespeicherten Hash liest. Die Anwendung selbst (authService.hashPassword) bleibt unveraendert.
const TEST_ROUNDS = 4;
const cache = new Map<string, Promise<string>>();

export function testPasswordHash(plain: string): Promise<string> {
  const known = cache.get(plain) ?? bcrypt.hash(plain, TEST_ROUNDS);
  cache.set(plain, known);
  return known;
}
