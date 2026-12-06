import { Router } from "express";
import { createWishlistStockInputSchema } from "@filapilot/shared";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { actorFromRequest } from "../services/auditService.js";
import { buildStockPreview, stockFromWishlist } from "../services/wishlistStockService.js";

// Gemountet unter /api/wishlist (vor dem Wunschlisten-Router, damit "/stock-preview" und "/stock" eigene Pfade bleiben).
export const wishlistStockRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;

// Vorschau "Bestand anlegen": die Wuensche der Bestellliste, aus denen noch keine Spulen angelegt wurden.
// Threat-Model: Ein anonymer Request koennte die Wunschliste auslesen oder Lager-Namen erfahren. Serverseitig erzwungen: requireAuth +
// requirePasswordAlreadyChanged; die Lagerliste enthaelt nur Lager, in denen der Nutzer bearbeiten darf (aus der Datenbank berechnet),
// der Lagervorschlag nennt nur solche Lager. Die Wunschliste selbst ist instanzweit sichtbar (wie GET /api/wishlist).
// Negativ-Test: anonym -> 401, Lagerliste ohne fremde/Betrachter-Lager (tests/security/wishlistStock.test.ts).
// SCOPE: user
wishlistStockRouter.get(
  "/stock-preview",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    sendData(res, await buildStockPreview(getAuthenticatedUser(req)));
  })
);

// Legt aus Wuenschen der Bestellliste ungeoeffnete Spulen im gewaehlten Lager an.
// Threat-Model: Ein anonymer Request, ein Fremder oder ein Betrachter koennte Spulen in ein fremdes Lager schreiben; derselbe Wunsch
// koennte doppelt (auch gleichzeitig) angelegt werden; eine riesige Anfrage koennte die Datenbank fluten; der Client koennte Preis,
// Material oder Menge selbst vorgeben. Serverseitig erzwungen: requireAuth + requirePasswordAlreadyChanged; die Rolle EDITOR wird in
// ALLEN Ziel-Lagern aus der Datenbank berechnet, bevor etwas geschieht (Fremder 404, Betrachter 403, dann wird nichts angelegt); die
// Angaben zur Spule stammen aus dem Wunsch in der Datenbank, der Client nennt nur Wunsch und Lager; jeder Wunsch wird vorab
// vorgemerkt (stockedAt), sodass er hoechstens einmal angelegt wird, auch bei gleichzeitigen Aufrufen; Zod strict mit hoechstens 100
// Eintraegen, jede Wunsch-ID nur einmal, hoechstens 200 Spulen insgesamt.
// Negativ-Tests: 401, Fremder 404, Betrachter 403, zweiter Aufruf legt nichts an, parallele Aufrufe legen einmal an, unvollstaendige
// Wuensche uebersprungen, ungueltige Eingaben und zu viele Spulen 400 (tests/security/wishlistStock.test.ts).
// SCOPE: user
wishlistStockRouter.post(
  "/stock",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = createWishlistStockInputSchema.parse(req.body);
    sendData(res, await stockFromWishlist(getAuthenticatedUser(req), input, actorFromRequest(req)));
  })
);
