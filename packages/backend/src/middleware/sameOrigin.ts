import type { IncomingHttpHeaders } from "node:http";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/apiResult.js";
import { env } from "../env.js";

const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function hostOf(origin: string): string | null {
  return URL.canParse(origin) ? new URL(origin).host : null;
}

// Threat-Model: Das Sitzungs-Cookie gilt fuer den Servernamen unabhaengig vom Port und wird bei Aufrufen von derselben
// "Website" mitgeschickt - eine fremde Seite oder ein anderer Dienst auf derselben NAS koennte so im Namen eines
// angemeldeten Benutzers aendern. Serverseitig erzwungen: aendernde Anfragen (und der Aufbau der Live-Verbindung) nur von
// der eigenen Oberflaeche. Ohne Herkunftsangabe (kein Browser) gibt es kein fremdes Cookie zu missbrauchen.
// Negativ-Tests: tests/security/originCheck.test.ts.
export function isForeignOrigin(headers: IncomingHttpHeaders): boolean {
  const origin = headers.origin;
  if (origin !== undefined && origin === env.FRONTEND_ORIGIN) {
    return false;
  }
  // Moderne Browser sagen selbst, ob der Aufruf von derselben Adresse kommt (nur ueber https bzw. localhost).
  const fetchSite = headers["sec-fetch-site"];
  if (fetchSite !== undefined) {
    return fetchSite !== "same-origin" && fetchSite !== "none";
  }
  return origin !== undefined && hostOf(origin) !== headers.host;
}

export function requireSameOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (!READ_ONLY_METHODS.has(req.method) && isForeignOrigin(req.headers)) {
    next(new AppError("FORBIDDEN", "Diese Anfrage kommt nicht von der FilaPilot-Oberfläche."));
    return;
  }
  next();
}
