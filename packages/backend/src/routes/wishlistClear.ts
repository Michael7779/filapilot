import { Router } from "express";
import { clearWishlistInputSchema, completeWishlistOrderInputSchema } from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData } from "../lib/apiResult.js";
import { requireAuth, requirePasswordAlreadyChanged, requireRole } from "../middleware/auth.js";
import { actorFromRequest, recordAudit } from "../services/auditService.js";
import { AWAITING_GUEST } from "../services/wishlistRules.js";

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
    const { includeGuests } = clearWishlistInputSchema.parse(req.body ?? {});
    const removed = await prisma.$transaction(async (tx) => {
      // Bestellte Artikel von Gaesten, die sie noch nicht uebernommen haben, bleiben stehen (ausser ausdruecklich mit)
      const items = await tx.wishlistItem.findMany({
        where: includeGuests ? {} : { NOT: AWAITING_GUEST },
        orderBy: { createdAt: "asc" },
        select: { id: true, title: true, quantity: true, addedByName: true }
      });
      await tx.wishlistItem.deleteMany({ where: { id: { in: items.map((item) => item.id) } } });
      // Versand und Rabatt gehoeren zur laufenden Sammelbestellung - mit der Liste sind auch sie erledigt
      if ((await tx.wishlistItem.count()) === 0) {
        await tx.wishlistOrderCost.deleteMany();
      }
      return items;
    });
    if (removed.length > 0) {
      await recordAudit({
        actor: actorFromRequest(req),
        action: "DELETE",
        area: "WISHLIST",
        description: `Wunschliste geleert (${removed.length} Einträge)`,
        before: Object.fromEntries(removed.map((item, index) => [`#${index + 1}`, `${item.quantity}x ${item.title} (${item.addedByName})`]))
      });
    }
    sendData(res, { deleted: removed.length });
  })
);

// "Bestellung erledigt" in der Abrechnung. Threat-Model: Ein normaler Nutzer koennte damit die bestellten Wuensche anderer samt
// Abrechnung loeschen; der Client koennte beliebige IDs schicken. Serverseitig erzwungen: anonym -> 401, ohne Admin-Rolle -> 403;
// geloescht wird nur, was in der Bestellliste steht UND bestellt oder erledigt ist - offene Wuensche und die uebrige Wunschliste
// nie. Versand/Rabatt verschwinden nur fuer Hersteller, von denen etwas geloescht wurde.
// Negativ-Tests: tests/security/wishlistCompleteOrder.test.ts
// SCOPE: global
wishlistClearRouter.post(
  "/complete-order",
  requireAuth,
  requirePasswordAlreadyChanged,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const { itemIds, includeGuests } = completeWishlistOrderInputSchema.parse(req.body);
    const removed = await prisma.$transaction(async (tx) => {
      const items = await tx.wishlistItem.findMany({
        where: { id: { in: itemIds }, inOrder: true, status: { in: ["ORDERED", "DONE"] }, ...(includeGuests ? {} : { NOT: AWAITING_GUEST }) },
        orderBy: { createdAt: "asc" },
        select: { id: true, title: true, quantity: true, addedByName: true, manufacturerId: true }
      });
      await tx.wishlistItem.deleteMany({ where: { id: { in: items.map((item) => item.id) } } });
      const manufacturerIds = items.map((item) => item.manufacturerId).filter((id): id is string => id !== null);
      await tx.wishlistOrderCost.deleteMany({ where: { manufacturerId: { in: manufacturerIds } } });
      return items;
    });
    if (removed.length > 0) {
      await recordAudit({
        actor: actorFromRequest(req),
        action: "DELETE",
        area: "WISHLIST",
        description: `Bestellung erledigt (${removed.length} Einträge gelöscht)`,
        before: Object.fromEntries(removed.map((item, index) => [`#${index + 1}`, `${item.quantity}x ${item.title} (${item.addedByName})`]))
      });
    }
    sendData(res, { deleted: removed.length });
  })
);
