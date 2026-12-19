import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/apiResult.js";

const ALLOWED_ENCODINGS = new Set(["identity", "gzip", "deflate"]);

// Muss VOR jedem Body-Parser laufen: dieser wuerde sonst auch Brotli (und neuere Verfahren) auspacken - ohne Anmeldung
// erreichbar, und der Brotli-Decoder von Node hatte eine Luecke (CVE-2026-111497). Negativ-Tests: tests/security/requestEncoding.test.ts.
export function rejectUnusualEncoding(req: Request, _res: Response, next: NextFunction): void {
  const encoding = req.headers["content-encoding"];
  if (encoding !== undefined && !ALLOWED_ENCODINGS.has(encoding.trim().toLowerCase())) {
    next(new AppError("VALIDATION_ERROR", "Die Kodierung der Anfrage wird nicht unterstützt."));
    return;
  }
  next();
}

// Express 5 laesst req.body bei Anfragen ohne Inhalt undefiniert (frueher ein leeres Objekt). Die Handler pruefen mit
// Zod auf ein Objekt - eine Anfrage ohne Inhalt, deren Felder alle freiwillig sind, soll weiterhin gelten.
export function defaultEmptyBody(req: Request, _res: Response, next: NextFunction): void {
  req.body ??= {};
  next();
}
