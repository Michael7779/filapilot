import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  FRONTEND_ORIGIN: z.string().url().default("http://localhost:5173"),
  // Anzahl vorgeschalteter Proxys, denen das Backend X-Forwarded-For glaubt. Nur der eigene Frontend-nginx: er ermittelt die
  // echte Adresse selbst (auch hinter dem Synology-Reverse-Proxy) und ueberschreibt den Header. Mehr Stufen wuerden erlauben,
  // die Absenderadresse zu faelschen und so das Anmelde-Limit zu umgehen.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
  BACKUP_FOLDER_PATH: z.string().default("/data/backups"),
  UPLOADS_FOLDER_PATH: z.string().default("/data/uploads"),
  LOG_FILE_PATH: z.string().default("/data/logs/filapilot.log")
});

export const env = envSchema.parse(process.env);
