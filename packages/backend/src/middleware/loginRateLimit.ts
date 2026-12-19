import { rateLimit } from "express-rate-limit";

// Zweite Bremse neben der Begrenzung je Absenderadresse: hoechstens so viele FEHLversuche je Benutzername, egal von wo sie
// kommen (eine Adresse laesst sich wechseln, der angegriffene Name nicht). Erfolgreiche Anmeldungen zaehlen nicht.
export function createLoginRateLimiter(limit: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: false,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => loginRateKey(req.body)
  });
}

export function loginRateKey(body: unknown): string {
  const username = typeof body === "object" && body !== null && "username" in body ? body.username : undefined;
  return typeof username === "string" ? `name:${username.trim().toLowerCase().slice(0, 64)}` : "name:?";
}

// Stryker disable next-line all: reine Weiche fuer die Testumgebung
export const loginRateLimiter = createLoginRateLimiter(process.env.NODE_ENV === "test" ? 10_000 : 15);
