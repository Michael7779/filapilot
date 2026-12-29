import { Router, type Request } from "express";
import { guestTakenInputSchema } from "@filapilot/shared";
import { AppError, sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { prisma } from "../prisma.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import { wisherIdOf } from "../services/guestWishlist.js";

// Gemountet unter /api/wishlist (vor dem Router mit "/:id").
export const wishlistGuestRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
// Zuruecknehmen geht nur kurz nach dem Vormerken (wenn das Anlegen in der anderen Installation gescheitert ist)
const RELEASE_WINDOW_MS = 5 * 60 * 1000;

function assertGuestCall(req: Request): void {
  if (!req.peer) {
    throw new AppError("NOT_FOUND", "Das gibt es nur über eine Verbindung.");
  }
}

// Threat-Model: Eine verbundene Installation koennte fremde Artikel als uebernommen markieren (sie wuerden dann nie angelegt) oder
// vom Gastgeber angelegte Artikel wieder freigeben (doppelte Spulen). Erzwungen: nur ueber eine Verbindung (sonst 404), nur eigene
// Artikel der Bestellliste, Zuruecknehmen nur innerhalb von 5 Minuten. Negativ-Tests: tests/security/groupOrder.test.ts.
// SCOPE: self
wishlistGuestRouter.post(
  "/taken",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    assertGuestCall(req);
    const { ids } = guestTakenInputSchema.parse(req.body);
    const user = getAuthenticatedUser(req);
    const now = new Date();
    const claimed: string[] = [];
    for (const id of ids) {
      const result = await prisma.wishlistItem.updateMany({
        where: { id, addedByUserId: wisherIdOf(req), inOrder: true, stockedAt: null },
        data: { stockedAt: now, status: "DONE", updatedByUserId: user.id, updatedByName: user.username }
      });
      if (result.count === 1) {
        claimed.push(id);
      }
    }
    if (claimed.length > 0) {
      await recordAudit({ actor: actorFromRequest(req), action: "EVENT", area: "WISHLIST", description: `${claimed.length} Artikel in die eigene Installation übernommen` });
    }
    sendData(res, { ids: claimed });
  })
);

// SCOPE: self
wishlistGuestRouter.post(
  "/release",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    assertGuestCall(req);
    const { ids } = guestTakenInputSchema.parse(req.body);
    await prisma.wishlistItem.updateMany({
      where: { id: { in: ids }, addedByUserId: wisherIdOf(req), stockedAt: { gt: new Date(Date.now() - RELEASE_WINDOW_MS) } },
      data: { stockedAt: null, status: "ORDERED" }
    });
    sendData(res, { ids });
  })
);
