import { Router } from "express";
import { z } from "zod";
import {
  CONTENT_FIELDS,
  bulkUpdateWishlistInputSchema,
  createWishlistItemInputSchema,
  setWishlistOrderCostInputSchema,
  updateWishlistItemInputSchema,
  type WishlistOrderCost
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { getAuthenticatedUser, requireAuth, requirePasswordAlreadyChanged } from "../middleware/auth.js";
import { omitUndefined } from "../lib/omitUndefined.js";
import { actorFromRequest, recordAudit, recordUpdate } from "../services/auditService.js";
import { findWisherOrThrow } from "../services/wishlistPeople.js";
import { assertGuestKeepsWisher, assertGuestMayChange, assertMayManageOrder, wisherIdOf, wisherOf } from "../services/guestWishlist.js";
import { WISHLIST_INCLUDE, toPublic, describeItem, contentSnapshot, wisherFields, findItemOrThrow, AWAITING_GUEST, assertCatalogRefsExist, assertDeliveryDecided, assertKindFits, changesShopTarget, assertUpdateFitsKind, assertBulkDeliveryDecided, describeBulkChanges } from "../services/wishlistRules.js";

export const wishlistRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;

const idParamSchema = z.string().uuid();

// Threat-Model: Ein anderer Nutzer koennte versuchen, Titel/Notiz/Menge eines fremden Wunsches zu veraendern oder
// ihn zu loeschen (die Liste ist absichtlich instanzweit, jeder eingeloggte Nutzer sieht und ergaenzt sie fuer eine
// Sammelbestellung). Serverseitig erzwungen: Lesen/Anlegen fuer jeden aktiven Nutzer; Inhalt (Titel/Notiz/Menge/
// Hersteller-Material-Verweis/Farbe) aendern oder loeschen nur der Ersteller oder ein Admin (403 sonst); den Status
// (offen/bestellt/erledigt) darf bewusst jeder aktive Nutzer setzen, damit alle an der Sammelbestellung mitwirken
// koennen; ein mitgeschickter Hersteller/Material-Verweis wird gegen die Stammdaten geprueft (400 bei unbekannt).
// Negativ-Tests: kein Cookie -> 401, fremder Inhalt aendern/loeschen -> 403, fremden Status setzen -> 200 (erlaubt).
// "Hinzugefuegt von" (addedByUserId): beim Anlegen darf jeder aktive Nutzer eine andere Person mit Zugriff waehlen; an einem
// bestehenden Wunsch ist es Inhalt (nur die eingetragene Person oder ein Admin, sonst 403). Unbekannte oder nicht
// freigeschaltete Konten -> 400, der Name kommt aus der Datenbank. Negativ-Tests: tests/security/wishlistPeople.test.ts.
// Zubehoer (Art und Shop-Link sind Inhalt): Link nur https ohne Zugangsdaten (sonst 400), keine Kombination mit Material,
// Farbe oder Lieferform (400). Negativ-Tests: tests/security/wishlistAccessory.test.ts.
// SCOPE: user
wishlistRouter.get(
  "/",
  ...requireActiveUser,
  asyncHandler(async (_req, res) => {
    const rows = await prisma.wishlistItem.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "asc" }],
      take: 500,
      include: WISHLIST_INCLUDE
    });
    sendData(res, rows.map(toPublic));
  })
);

// Aufraeumen: entfernt alle erledigten Eintraege auf einmal (OP-W1) - die Liste waechst sonst unbegrenzt. Wie beim
// Setzen des Status darf das jeder aktive Nutzer, nicht nur der/die Ersteller:in der einzelnen Eintraege.
// SCOPE: user
wishlistRouter.delete(
  "/done",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    assertMayManageOrder(req);
    // Erledigte Artikel von Gaesten, die sie noch nicht in ihr Lager uebernommen haben, bleiben stehen
    const where = { status: "DONE" as const, NOT: AWAITING_GUEST };
    const done = await prisma.wishlistItem.findMany({ where, select: { id: true } });
    if (done.length === 0) {
      sendData(res, { deleted: 0 });
      return;
    }
    await prisma.wishlistItem.deleteMany({ where: { id: { in: done.map((item) => item.id) } } });
    // Nebenkosten (Versand/Rabatt) gehoeren zu einer laufenden Sammelbestellung: ist fuer einen Hersteller nichts mehr auf
    // der Liste, verschwinden sie mit, damit sie nicht in die naechste Bestellung rutschen.
    await prisma.wishlistOrderCost.deleteMany({ where: { manufacturer: { wishlistItems: { none: {} } } } });
    await recordAudit({
      actor: actorFromRequest(req),
      action: "EVENT",
      area: "WISHLIST",
      description: `${done.length} erledigte Einträge entfernt`
    });
    sendData(res, { deleted: done.length });
  })
);

// SCOPE: user
wishlistRouter.post(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = createWishlistItemInputSchema.parse(req.body);
    assertKindFits(input);
    await assertCatalogRefsExist(input.manufacturerId, input.materialId);
    const user = getAuthenticatedUser(req);
    assertGuestKeepsWisher(req, input.addedByUserId);
    const wisher = input.addedByUserId && !req.peer ? await findWisherOrThrow(input.addedByUserId) : await wisherOf(req);
    const created = await prisma.wishlistItem.create({
      data: { ...input, addedByUserId: wisher.id, addedByName: wisher.username },
      include: WISHLIST_INCLUDE
    });
    await recordAudit({
      actor: actorFromRequest(req),
      action: "CREATE",
      area: "WISHLIST",
      entityId: created.id,
      description: wisher.id === user.id ? describeItem(created) : `${describeItem(created)} (für ${wisher.username})`,
      after: contentSnapshot(created)
    });
    sendData(res, toPublic(created), 201);
  })
);

// Nebenkosten je Hersteller fuer die Abrechnung der Sammelbestellung. Threat-Model: anonym -> 401; wie Status/Auswahl darf
// jeder aktive Nutzer sie setzen (gemeinsame Sammelbestellung, Aenderungen stehen im Protokoll). Serverseitig erzwungen:
// nur ganze Cent-Betraege 0..1.000.000 und ausschliesslich shippingCents/discountCents (strict, sonst 400), ein
// unbekannter Hersteller ergibt 404. Negativ-Tests: tests/security/wishlist.test.ts.
// SCOPE: user
wishlistRouter.get(
  "/costs",
  ...requireActiveUser,
  asyncHandler(async (_req, res) => {
    const rows = await prisma.wishlistOrderCost.findMany({ select: { manufacturerId: true, shippingCents: true, discountCents: true } });
    sendData(res, rows satisfies WishlistOrderCost[]);
  })
);

// SCOPE: user
wishlistRouter.put(
  "/costs/:manufacturerId",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    assertMayManageOrder(req);
    const manufacturerId = idParamSchema.parse(req.params.manufacturerId);
    const input = setWishlistOrderCostInputSchema.parse(req.body);
    const user = getAuthenticatedUser(req);
    const manufacturer = await prisma.manufacturer.findUnique({ where: { id: manufacturerId }, select: { name: true } });
    if (!manufacturer) {
      throw new AppError("NOT_FOUND", "Hersteller wurde nicht gefunden.");
    }
    const saved = await prisma.wishlistOrderCost.upsert({
      where: { manufacturerId },
      create: { manufacturerId, ...input, updatedByName: user.username },
      update: { ...input, updatedByName: user.username },
      select: { manufacturerId: true, shippingCents: true, discountCents: true }
    });
    await recordAudit({
      actor: actorFromRequest(req),
      action: "EVENT",
      area: "WISHLIST",
      entityId: manufacturerId,
      description: `Nebenkosten ${manufacturer.name}: Versand ${(saved.shippingCents / 100).toFixed(2)} EUR, Rabatt ${(saved.discountCents / 100).toFixed(2)} EUR`
    });
    sendData(res, saved satisfies WishlistOrderCost);
  })
);

// Bestellliste: Auswahl (inOrder) und/oder Status fuer mehrere Wuensche auf einmal setzen. Threat-Model: anonym -> 401;
// eingeloggte Nutzer duerfen Auswahl und Status wie bei der Einzel-Route auch bei fremden Wuenschen setzen (gemeinsame
// Sammelbestellung), aber NIE Inhalt - das Schema ist strict(), Titel/Menge/... werden mit 400 abgelehnt, und die IDs sind
// auf 500 begrenzt. Negativ-Tests: tests/security/wishlist.test.ts (401, 400 bei Inhaltsfeldern/leerer/zu langer Liste).
// Muss vor "/:id" stehen, sonst wuerde "bulk" als ID gelesen.
// SCOPE: user
wishlistRouter.patch(
  "/bulk",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const input = bulkUpdateWishlistInputSchema.parse(req.body);
    const user = getAuthenticatedUser(req);
    await assertGuestMayChange(req, input.ids);
    await assertBulkDeliveryDecided(input);
    const result = await prisma.wishlistItem.updateMany({
      where: { id: { in: input.ids } },
      data: omitUndefined({
        status: input.status,
        inOrder: input.inOrder,
        unitPriceCents: input.unitPriceCents,
        delivery: input.delivery,
        updatedByUserId: user.id,
        updatedByName: user.username
      })
    });
    if (result.count > 0) {
      const changes = describeBulkChanges(input);
      await recordAudit({
        actor: actorFromRequest(req),
        action: "EVENT",
        area: "WISHLIST",
        description: `${result.count} Einträge geändert (${changes.join(", ")})`
      });
    }
    sendData(res, { updated: result.count });
  })
);

// SCOPE: self (Inhalt) bzw. user (Status und Bestellliste-Auswahl)
wishlistRouter.patch(
  "/:id",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const input = updateWishlistItemInputSchema.parse(req.body);
    await assertCatalogRefsExist(input.manufacturerId, input.materialId);
    const user = getAuthenticatedUser(req);
    const before = await findItemOrThrow(id);

    assertGuestKeepsWisher(req, input.addedByUserId);
    await assertGuestMayChange(req, [id]);
    const touchesContent = CONTENT_FIELDS.some((field) => input[field] !== undefined);
    if (touchesContent && user.role !== "ADMIN" && wisherIdOf(req) !== before.addedByUserId) {
      throw new AppError("FORBIDDEN", "Nur wer den Wunsch hinzugefügt hat oder ein Admin darf ihn ändern.");
    }
    assertUpdateFitsKind(before, input);
    assertDeliveryDecided(before, input);

    const updated = await prisma.wishlistItem.update({
      where: { id },
      data: omitUndefined({
        ...input,
        ...(await wisherFields(input.addedByUserId)),
        ...(changesShopTarget(input) ? { restockWatch: false } : {}),
        updatedByUserId: user.id,
        updatedByName: user.username
      }),
      include: WISHLIST_INCLUDE
    });
    await recordUpdate({
      actor: actorFromRequest(req),
      area: "WISHLIST",
      entityId: id,
      description: describeItem(updated),
      before: contentSnapshot(before),
      after: contentSnapshot(updated)
    });
    sendData(res, toPublic(updated));
  })
);

// SCOPE: self
wishlistRouter.delete(
  "/:id",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const user = getAuthenticatedUser(req);
    const before = await findItemOrThrow(id);
    if (user.role !== "ADMIN" && wisherIdOf(req) !== before.addedByUserId) {
      throw new AppError("FORBIDDEN", "Nur wer den Wunsch hinzugefügt hat oder ein Admin darf ihn löschen.");
    }
    await prisma.wishlistItem.delete({ where: { id } });
    await recordAudit({
      actor: actorFromRequest(req),
      action: "DELETE",
      area: "WISHLIST",
      entityId: id,
      description: describeItem(before),
      before: contentSnapshot(before)
    });
    sendData(res, { deleted: true });
  })
);
