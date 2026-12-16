import { Router } from "express";
import { orderImportInputSchema, orderImportPreviewInputSchema } from "@filapilot/shared";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest } from "../services/auditService.js";
import { applyOrderImport, previewOrderImport } from "../services/orderImportService.js";

// Gemountet unter /api/wishlist (vor dem Wunschlisten-Router, damit "/order-import" ein eigener Pfad bleibt).
export const wishlistOrderImportRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;

// Liest eine hochgeladene Bestellbestaetigung (.eml als Text) und schlaegt die Zuordnung vor. Speichert nichts.
// Threat-Model: Ein anonymer Request koennte das Lesen/Zerlegen beliebiger Mails als Rechenlast nutzen; eine praeparierte Mail koennte
// das Programm ausbremsen oder Unsinn in die Wunschliste bringen; persoenliche Daten der Mail (Name, Adresse) koennten durchsickern.
// Serverseitig erzwungen: requireAuth + requirePasswordAlreadyChanged; Zod strict mit hoechstens 1,5 Mio. Zeichen (der JSON-Parser
// begrenzt ohnehin auf 2 MB); der Parser liest nur Positionen, Summen, Nummer und Datum und gibt nie Name oder Adresse zurueck;
// unlesbare Dateien -> 400 ohne Details; die Antwort nennt nur Nutzername und ID der Konten mit Filament-Zugriff (wie die Namen an den Wuenschen).
// Negativ-Tests: 401, 400 bei fremden Schluesseln/leerem/zu grossem/unbrauchbarem Inhalt, keine persoenlichen Daten in der Antwort
// (tests/security/wishlistOrderImport.test.ts).
// SCOPE: user
wishlistOrderImportRouter.post(
  "/order-import/preview",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = orderImportPreviewInputSchema.parse(req.body);
    sendData(res, await previewOrderImport(input.content));
  })
);

// Uebernimmt die Bestellung in die Bestellliste: ordnet Wuensche zu (bestellt, Lieferform, Preis) und legt fuer den Rest neue an.
// Threat-Model: Ein anonymer Request oder ein Nutzer koennte Wuensche fremder Personen umstellen, Wuensche fuer beliebige Konten anlegen,
// dieselbe Bestellung doppelt uebernehmen (auch gleichzeitig) oder einen Wunsch zwei Bestellungen zuordnen. Wie Status, Auswahl und Preis
// darf jeder aktive Nutzer die gemeinsame Bestellung pflegen; serverseitig erzwungen: requireAuth + requirePasswordAlreadyChanged; die
// Zuordnung der Wuensche berechnet der Server aus der Datenbank (der Client nennt nur Material, Farbe, Menge, Lieferform, Preis, "fuer
// wen"); "fuer wen" nur fuer Konten mit Filament-Zugriff (sonst 400); dieselbe Bestellnummer nur einmal (409, unter Sperre); jeder Wunsch
// wird bedingt belegt (orderRef leer); alles in einer Transaktion; Zod strict, hoechstens 100 Positionen, Preise 0..10.000 EUR.
// Zubehoer (nicht Filament): der Client nennt Titel, Menge, Preis und optional einen Zubehoer-Wunsch; belegt wird nur ein offener
// Zubehoer-Wunsch mit nicht groesserer Menge (sonst 400, alles oder nichts). Eine schon uebernommene Bestellung nimmt Zubehoer
// genau einmal nach - ohne Filament-Positionen und ohne Versand/Rabatt (tests/security/wishlistOrderImportAccessory.test.ts).
// Negativ-Tests: 401, zweite Uebernahme 409, parallele Uebernahmen nur einmal, fremder Nutzer 400, fremde Schluessel 400, Wunsch einer
// anderen Bestellung bleibt unberuehrt (tests/security/wishlistOrderImport.test.ts).
// SCOPE: user
wishlistOrderImportRouter.post(
  "/order-import",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = orderImportInputSchema.parse(req.body);
    sendData(res, await applyOrderImport(getAuthenticatedUser(req), input, actorFromRequest(req)), 201);
  })
);
