import { defineConfig } from "prisma/config";

// Ab Prisma 7 steht die Datenbank-Adresse hier statt im Schema. Ohne DATABASE_URL (z.B. "prisma generate" beim Bauen) bleibt sie
// leer - nur die Befehle, die wirklich mit der Datenbank reden, brauchen sie.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: process.env.DATABASE_URL ?? "" }
});
