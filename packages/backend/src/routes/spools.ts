import { isRecordNotFound } from "../lib/prismaErrors.js";
import { Router } from "express";
import { z } from "zod";
import {
  createSpoolInputSchema,
  spoolArchiveFilterSchema,
  updateSpoolInputSchema,
  type SpoolArchiveFilter
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { getAuthenticatedUser } from "../middleware/auth.js";
import { toPublicSpool, toPublicSpoolWithRelations } from "../lib/mappers.js";
import { omitUndefined } from "../lib/omitUndefined.js";
import { describeSpool, spoolSnapshot } from "../lib/auditSnapshots.js";
import { actorFromRequest, recordAudit, recordUpdate, listEntityHistory } from "../services/auditService.js";
import { recordWeightChange } from "../services/spoolWeightLog.js";
import { spoolsToCsv, spoolsToXlsx } from "../services/spoolExportService.js";
import {
  accessibleInventoryIds,
  requireAccessToObjectInventory,
  requireInventoryRole
} from "../services/inventoryAccess.js";
import { requireActiveUser, idParamSchema, SPOOL_INCLUDE, inventoryOf, findSpoolOrThrow } from "./spoolShared.js";
import { assertMaterialExists, assertMaterialMatchesManufacturer, assertManufacturerExists, resolveCustomFields } from "../services/spoolValidation.js";

import { relocateSpools } from "../services/spoolMoveService.js";
import { assertNotInTransfer } from "../services/transferLock.js";

export const spoolsRouter = Router();

const listQuerySchema = z.object({
  inventoryId: z.union([z.literal("all"), z.string().uuid()]),
  archived: spoolArchiveFilterSchema.default("exclude")
});

function archiveWhere(filter: SpoolArchiveFilter): { archivedAt?: null | { not: null } } {
  if (filter === "exclude") {
    return { archivedAt: null };
  }
  return filter === "only" ? { archivedAt: { not: null } } : {};
}

// Threat-Model: Ein anonymer Request koennte den Filament-Bestand einsehen oder aendern; ein angemeldeter Benutzer ohne
// Mitgliedschaft koennte Spulen eines fremden Lagers lesen, aendern, loeschen oder in ein fremdes Lager schieben.
// Serverseitig erzwungen: requireAuth + requirePasswordAlreadyChanged auf jeder Route; die Rolle im Lager wird aus der
// Datenbank berechnet (bei Einzel-Spulen aus dem Lager der Spule, nie aus dem Client): lesen VIEWER, schreiben EDITOR,
// Verschieben EDITOR im Quell- UND Ziel-Lager; ohne Zugriff 404. "inventoryId=all" liefert nur Lager mit Mitgliedschaft.
// Negativ-Tests: kein Cookie -> 401, mustChangePassword -> 403, Fremder -> 404, Betrachter beim Schreiben -> 403.
// Archivieren/Wiederherstellen braucht Bearbeiten wie jede Aenderung; der Gewichtsverlauf wird nur hier im Server geschrieben.
// lastModifiedAt (R26): ein Nutzer koennte versuchen, das Aenderungsdatum einer Spule selbst zu faelschen. Serverseitig
// erzwungen: das Feld ist in updateSpoolInputSchema nicht enthalten (Zod verwirft unbekannte Body-Felder), jede
// schreibende Route setzt es ausschliesslich selbst per new Date(). Negativ-Test: PATCH mit lastModifiedAt im Body
// aendert nur den serverseitig gesetzten Wert, nie den mitgeschickten (tests/security/spools.test.ts).
// SCOPE: user
spoolsRouter.get(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { inventoryId, archived } = listQuerySchema.parse(req.query);
    const user = getAuthenticatedUser(req);
    let where: { inventoryId: string } | { inventoryId: { in: string[] } };
    if (inventoryId === "all") {
      where = { inventoryId: { in: await accessibleInventoryIds(user) } };
    } else {
      await requireInventoryRole(user, inventoryId, "VIEWER");
      where = { inventoryId };
    }
    const spools = await prisma.spool.findMany({
      where: { ...where, ...archiveWhere(archived) },
      include: SPOOL_INCLUDE,
      orderBy: { createdAt: "desc" }
    });
    sendData(
      res,
      spools.map((spool) => toPublicSpoolWithRelations(spool))
    );
  })
);

// Preis-Vorschlaege fuer das Formular "Neue Spule": je Hersteller + Material + Art (Nachfuellung / mit Spule) der zuletzt
// eingetragene Kaufpreis, unabhaengig von der Farbe - auch von archivierten Spulen (aufgebrauchte Spulen vergessen den Preis nicht).
// Threat-Model: Ein Benutzer koennte darueber Kaufpreise aus Lagern lesen, in denen er kein Mitglied ist. Serverseitig
// erzwungen: nur Spulen der Lager mit Mitgliedschaft (accessibleInventoryIds, aus der Datenbank berechnet, nie aus dem
// Client); die Route nimmt keine Parameter entgegen und liefert nur IDs + Preis, keine Spulen-Details. Negativ-Tests:
// kein Cookie -> 401, Preis einer fremden Spule taucht nicht auf (tests/security/spoolPriceSuggestions.test.ts).
// SCOPE: user
spoolsRouter.get(
  "/price-suggestions",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const inventoryIds = await accessibleInventoryIds(getAuthenticatedUser(req));
    const rows = await prisma.spool.findMany({
      where: { inventoryId: { in: inventoryIds }, purchasePriceCents: { not: null } },
      select: { manufacturerId: true, materialId: true, isRefill: true, purchasePriceCents: true },
      orderBy: { createdAt: "desc" },
      distinct: ["manufacturerId", "materialId", "isRefill"]
    });
    sendData(
      res,
      rows.flatMap((row) =>
        row.purchasePriceCents === null
          ? []
          : [{ manufacturerId: row.manufacturerId, materialId: row.materialId, isRefill: row.isRefill, priceCents: row.purchasePriceCents }]
      )
    );
  })
);

// Export als Datei zum Herunterladen (CSV/JSON) - vor "/:id" registriert, sonst wuerde "export" als ID gelesen.
// Threat-Model: Ein Benutzer ohne Zugriff koennte den Bestand eines fremden Lagers exportieren (Kaufpreise,
// Lagerort). Serverseitig erzwungen: dieselbe Rechtepruefung wie beim Lesen der Liste (VIEWER, "all" nur eigene
// Lager); die Datei enthaelt nur Felder, die der Client ohnehin ueber die Liste sehen darf.
// Negativ-Test: fremdes Lager -> 404 (tests/security/spools.test.ts, "lehnt Export eines fremden Lagers ab").
// SCOPE: user
spoolsRouter.get(
  "/export",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { inventoryId, archived } = listQuerySchema.parse(req.query);
    const format = z.enum(["csv", "json", "xlsx"]).default("csv").parse(req.query.format);
    const user = getAuthenticatedUser(req);
    let where: { inventoryId: string } | { inventoryId: { in: string[] } };
    if (inventoryId === "all") {
      where = { inventoryId: { in: await accessibleInventoryIds(user) } };
    } else {
      await requireInventoryRole(user, inventoryId, "VIEWER");
      where = { inventoryId };
    }
    const rows = await prisma.spool.findMany({
      where: { ...where, ...archiveWhere(archived) },
      include: SPOOL_INCLUDE,
      orderBy: { createdAt: "desc" }
    });
    const spools = rows.map((spool) => toPublicSpoolWithRelations(spool));
    const materials = await prisma.material.findMany({ select: { id: true, densityGCm3: true, filamentDiameterMm: true } });
    const densityByMaterialId = new Map(materials.map((material) => [material.id, material.densityGCm3]));
    const diameterByMaterialId = new Map(materials.map((material) => [material.id, material.filamentDiameterMm]));

    const filename = `filapilot-spulen-${new Date().toISOString().slice(0, 10)}.${format}`;
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    if (format === "json") {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.send(JSON.stringify(spools, null, 2));
    } else if (format === "xlsx") {
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.send(Buffer.from(await spoolsToXlsx(spools, densityByMaterialId, diameterByMaterialId)));
    } else {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      // BOM voranstellen, damit Excel Umlaute korrekt als UTF-8 erkennt statt als Windows-1252 zu raten.
      res.send("﻿" + spoolsToCsv(spools, densityByMaterialId, diameterByMaterialId));
    }
  })
);

// SCOPE: user
spoolsRouter.get(
  "/:id",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const spool = await findSpoolOrThrow(idParamSchema.parse(req.params.id));
    await requireAccessToObjectInventory(getAuthenticatedUser(req), spool.inventoryId, "VIEWER");
    sendData(res, toPublicSpoolWithRelations(spool));
  })
);

// Protokoll dieser einen Spule (aus dem allgemeinen Aenderungsverlauf, nur die Eintraege dieser Spule).
// Threat-Model: Ein Benutzer ohne Zugriff auf das Lager der Spule koennte ihre Historie einsehen (Kaufpreis,
// wer sie wann geaendert hat). Serverseitig erzwungen: dieselbe VIEWER-Pruefung wie beim Lesen der Spule selbst;
// die Abfrage filtert serverseitig fest auf area=SPOOL und diese eine entityId (nie andere Bereiche/Objekte).
// Negativ-Test: fremde Spule -> 404 (tests/security/spools.test.ts).
// SCOPE: user
spoolsRouter.get(
  "/:id/history",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const spool = await findSpoolOrThrow(id);
    await requireAccessToObjectInventory(getAuthenticatedUser(req), spool.inventoryId, "VIEWER");
    sendData(res, await listEntityHistory("SPOOL", id));
  })
);

// SCOPE: user
spoolsRouter.post(
  "/",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const { alreadyOpened, ...input } = createSpoolInputSchema.parse(req.body);
    await requireInventoryRole(getAuthenticatedUser(req), input.inventoryId, "EDITOR");
    await assertMaterialExists(input.materialId);
    await assertManufacturerExists(input.manufacturerId);
    await assertMaterialMatchesManufacturer(input.materialId, input.manufacturerId);
    const customFields = await resolveCustomFields(input.customFields);
    const created = await prisma.spool.create({
      data: { ...input, customFields, openedAt: alreadyOpened ? new Date() : null },
      include: SPOOL_INCLUDE
    });
    await recordAudit({
      actor: actorFromRequest(req),
      action: "CREATE",
      area: "SPOOL",
      entityId: created.id,
      inventory: inventoryOf(created),
      description: describeSpool(created),
      after: spoolSnapshot(created)
    });
    sendData(res, toPublicSpool(created), 201);
  })
);

// SCOPE: user
spoolsRouter.patch(
  "/:id",
  ...requireActiveUser,
  asyncHandler(async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const input = updateSpoolInputSchema.parse(req.body);
    const user = getAuthenticatedUser(req);

    const before = await findSpoolOrThrow(id);
    await requireAccessToObjectInventory(user, before.inventoryId, "EDITOR");
    assertNotInTransfer(before);
    // Verschieben: auch im Ziel-Lager muss der Benutzer bearbeiten duerfen.
    if (input.inventoryId && input.inventoryId !== before.inventoryId) {
      await requireInventoryRole(user, input.inventoryId, "EDITOR");
    }
    if (input.materialId) {
      await assertMaterialExists(input.materialId);
    }
    if (input.manufacturerId) {
      await assertManufacturerExists(input.manufacturerId);
    }
    if (input.materialId || input.manufacturerId) {
      await assertMaterialMatchesManufacturer(
        input.materialId ?? before.materialId,
        input.manufacturerId ?? before.manufacturerId
      );
    }

    const customFields = input.customFields !== undefined ? await resolveCustomFields(input.customFields) : undefined;
    // lastModifiedAt ist kein Feld von updateSpoolInputSchema (siehe spool.ts im shared-Paket) - der Client kann es
    // also nie selbst setzen, auch nicht ueber ein zusaetzliches Feld im Request-Body (Zod wirft unbekannte Keys weg).
    const updated = await prisma.spool
      .update({ where: { id }, data: omitUndefined({ ...input, customFields, lastModifiedAt: new Date() }), include: SPOOL_INCLUDE })
      .catch((err: unknown) => {
        if (isRecordNotFound(err)) {
          throw new AppError("NOT_FOUND", "Spule wurde nicht gefunden.");
        }
        throw err;
      });
    // Verschieben: Gewichtsverlauf zieht mit, das AMS-Fach im alten Lager wird geleert
    const targetId = input.inventoryId;
    if (targetId && targetId !== before.inventoryId) {
      await prisma.$transaction((tx) => relocateSpools(tx, [id], before.inventoryId, targetId));
    }
    // Aenderung des Restgewichts fuer die Zeit-Statistik festhalten (nur bei echter Aenderung)
    const openedAt = await recordWeightChange({
      spoolId: id,
      inventoryId: updated.inventoryId,
      before: before.remainingWeightG,
      after: updated.remainingWeightG,
      source: "MANUAL"
    });
    await recordUpdate({
      actor: actorFromRequest(req),
      area: "SPOOL",
      entityId: id,
      inventory: inventoryOf(updated),
      description: describeSpool(updated),
      before: spoolSnapshot(before),
      after: spoolSnapshot(updated)
    });
    sendData(res, toPublicSpool(openedAt ? { ...updated, openedAt } : updated));
  })
);
