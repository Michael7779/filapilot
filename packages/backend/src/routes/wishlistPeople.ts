import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { listWishlistPeople } from "../services/wishlistPeople.js";

export const wishlistPeopleRouter = Router();

// Threat-Model: anonym -> 401, ohne Freigabe der Filamentverwaltung -> 403 (Freigabe haengt an der Einbindung in app.ts);
// herausgegeben werden nur id und Benutzername (beides steht ohnehin an den Wuenschen), nie E-Mail, Rolle oder Hash.
// Negativ-Tests: tests/security/wishlistPeople.test.ts.
// SCOPE: user
wishlistPeopleRouter.get(
  "/people",
  requireAuth,
  requirePasswordAlreadyChanged,
  asyncHandler(async (_req, res) => {
    sendData(res, await listWishlistPeople());
  })
);
