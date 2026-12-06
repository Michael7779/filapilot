import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { getShopState, refreshShopAvailability } from "../services/bambuShopService.js";

// Gemountet unter /api/wishlist (vor dem Wunschlisten-Router, damit "/availability" ein eigener Pfad bleibt).
export const wishlistAvailabilityRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const refreshInputSchema = z.object({}).strict();

// Stand der Lieferbarkeit im Bambu-Shop (aus dem Speicher des Servers, ohne Abfrage beim Shop).
// Threat-Model: Ein anonymer Request koennte die Lieferbarkeit lesen (unkritisch, oeffentliche Shop-Daten), soll aber trotzdem nicht ohne
// Anmeldung erreichbar sein. Serverseitig erzwungen: requireAuth + requirePasswordAlreadyChanged; die Antwort enthaelt nur Varianten
// (Farbe, Lieferform, Preis, lieferbar), keine Interna.
// Negativ-Test: anonym -> 401 (tests/security/wishlistAvailability.test.ts).
// SCOPE: user
wishlistAvailabilityRouter.get(
  "/availability",
  ...requireActiveUser,
  asyncHandler(async (_req, res) => {
    sendData(res, getShopState());
  })
);

// Fragt die Produktseiten im Bambu-Shop ab (nur die, die Wuensche brauchen).
// Threat-Model: Ein eingeloggter Nutzer koennte den Shop ueber "Pruefen" belasten oder eine eigene Adresse abrufen lassen; ein anonymer
// Request koennte dasselbe versuchen. Serverseitig erzwungen: requireAuth + requirePasswordAlreadyChanged; der Body ist ein leeres
// Objekt (Zod strict, jede Angabe -> 400), also kein Anteil des Clients an Adressen oder Seitenzahl; die Seiten kommen aus der festen
// Liste und den Wuenschen in der Datenbank; hoechstens eine Runde pro Minute und nie zwei gleichzeitig (eine zu frueh gestellte
// Anfrage fragt den Shop nicht ab und liefert den bisherigen Stand). Eine unlesbare Antwort des Shops aendert den Stand nicht (502).
// Negativ-Tests: 401, Body mit Angaben 400, zweiter Aufruf innerhalb einer Minute fragt den Shop nicht erneut, Shop-Fehler -> 502
// ohne Aenderung (tests/security/wishlistAvailability.test.ts).
// SCOPE: user
wishlistAvailabilityRouter.post(
  "/availability/refresh",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    refreshInputSchema.parse(req.body ?? {});
    sendData(res, await refreshShopAvailability());
  })
);
