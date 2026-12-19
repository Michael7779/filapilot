import winston from "winston";
import { env } from "./env.js";

export const logger = winston.createLogger({
  level: env.NODE_ENV === "production" ? "info" : "debug",
  format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
  transports: [
    new winston.transports.Console(),
    // Begrenzt: sonst waechst die Datei, bis die Platte voll ist (hoechstens 5 x 5 MB, neueste Eintraege in der Hauptdatei).
    new winston.transports.File({ filename: env.LOG_FILE_PATH, maxsize: 5 * 1024 * 1024, maxFiles: 5, tailable: true })
  ]
});
