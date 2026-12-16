import { Router } from "express";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { requireAuth, requirePasswordAlreadyChanged, requireRole } from "../middleware/auth.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";

export const wishlistClearRouter = Router();

// Threat-Model: Ein normaler Nutzer koennte versuchen, die Wuensche aller anderen auf einen Schlag zu loeschen (einzeln
// darf er nur seine eigenen). Serverseitig erzwungen: anonym -> 401, ohne Admin-Rolle -> 403, ohne Freigabe der
// Filamentverwaltung -> 403 (Einbindung in app.ts); die geloeschten Wuensche stehen mit Menge und Person im Protokoll.
// Negativ-Tests: tests/security/wishlistClear.test.ts. Muss vor dem Router mit "/:id" eingebunden sein.
// SCOPE: global
wishlistClearRouter.delete(
  "/all",
  requireAuth,
  requirePasswordAlreadyChanged,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const removed = await prisma.$transaction(async (tx) => {
      const items = await tx.wishlistItem.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, title: true, quantity: true, addedByName: true } });
      await tx.wishlistItem.deleteMany({ where: { id: { in: items.map((item) => item.id) } } });
      // Versand und Rabatt gehoeren zur laufenden Sammelbestellung - mit der Liste sind auch sie erledigt
      await tx.wishlistOrderCost.deleteMany();
      return items;
    });
    if (removed.length > 0) {
      await recordAudit({
        actor: actorFromRequest(req),
        action: "DELETE",
        area: "WISHLIST",
        description: `Wunschliste geleert (${removed.length} Eintraege)`,
        before: Object.fromEntries(removed.map((item, index) => [`#${index + 1}`, `${item.quantity}x ${item.title} (${item.addedByName})`]))
      });
    }
    sendData(res, { deleted: removed.length });
  })
);
