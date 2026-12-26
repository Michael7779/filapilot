import { Router } from "express";
import type { MaterialProfile as MaterialProfileRow } from "@prisma/client";
import {
  materialProfileTypeSchema,
  materialProfileValuesSchema,
  mergeMaterialProfiles,
  type MaterialProfile,
  type MaterialProfileEntry
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError, sendData } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { requireAuth, requirePasswordAlreadyChanged, requireRole } from "../middleware/auth.js";
import { actorFromRequest, recordAudit, type Snapshot } from "../services/auditService.js";

export const materialProfilesRouter = Router();

const requireActiveUser = [requireAuth, requirePasswordAlreadyChanged] as const;
const requireAdmin = [...requireActiveUser, requireRole("ADMIN")] as const;
// So viele eigene Eintraege (weitere Arten) sind moeglich - die Standardwerte zaehlen nicht mit
const MAX_CUSTOM_PROFILES = 200;

// Threat-Model: Ein anonymer Request oder ein Nutzer ohne Freigabe der Filamentverwaltung koennte die Eigenschaften lesen; ein normaler Nutzer
// koennte die gemeinsamen Werte aendern oder zuruecksetzen. Serverseitig erzwungen: requireAuth + Freigabe (Filamentverwaltung, in app.ts)
// zum Lesen, requireRole("ADMIN") zum Aendern und Zuruecksetzen; Werte und Bezeichnung der Art werden mit Zod geprueft (Bereiche, kein Markup,
// keine Steuerzeichen, hoechstens 200 eigene Arten); unbekannte Felder im Body werden verworfen, die Datenbank-ID und der Schluessel kommen
// nie vom Client. Negativ-Tests: tests/security/materialProfiles.test.ts (401, 403, 400, 404).

function toProfile(row: MaterialProfileRow): MaterialProfile {
  return {
    type: row.type,
    printability: row.printability,
    strength: row.strength,
    toughness: row.toughness,
    heatResistance: row.heatResistance,
    heatResistanceC: row.heatResistanceC,
    flexibility: row.flexibility,
    uvResistance: row.uvResistance,
    nozzleMinC: row.nozzleMinC,
    nozzleMaxC: row.nozzleMaxC,
    bedMinC: row.bedMinC,
    bedMaxC: row.bedMaxC,
    enclosure: row.enclosure,
    drying: row.drying,
    abrasive: row.abrasive,
    odor: row.odor,
    warping: row.warping,
    useCases: row.useCases
  };
}

async function currentEntries(): Promise<MaterialProfileEntry[]> {
  const rows = await prisma.materialProfile.findMany({ take: MAX_CUSTOM_PROFILES });
  return mergeMaterialProfiles(rows.map((row) => toProfile(row)));
}

function snapshotOf(entry: MaterialProfileEntry | undefined): Snapshot | null {
  if (!entry) {
    return null;
  }
  // Nur die Werte, nicht die Kennzeichen der Liste (builtIn/customized)
  return Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "builtIn" && key !== "customized"));
}

// SCOPE: user
materialProfilesRouter.get(
  "/",
  ...requireActiveUser,
  asyncHandler(async (_req, res) => {
    sendData(res, await currentEntries());
  })
);

// SCOPE: global
materialProfilesRouter.put(
  "/:type",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const type = materialProfileTypeSchema.parse(req.params.type);
    const values = materialProfileValuesSchema.parse(req.body);
    const typeKey = type.toLowerCase();
    const before = (await currentEntries()).find((entry) => entry.type.toLowerCase() === typeKey);
    const existing = await prisma.materialProfile.findUnique({ where: { typeKey }, select: { id: true } });
    if (!existing && (await prisma.materialProfile.count()) >= MAX_CUSTOM_PROFILES) {
      throw new AppError("CONFLICT", "Es gibt schon zu viele eigene Materialarten.");
    }
    // Eine bestehende Zeile behaelt ihre Schreibweise der Art, damit "pla" nicht die Anzeige von "PLA" aendert
    const saved = await prisma.materialProfile.upsert({
      where: { typeKey },
      create: { typeKey, type, ...values },
      update: values
    });
    const entries = await currentEntries();
    await recordAudit({
      actor: actorFromRequest(req),
      action: before?.customized ? "UPDATE" : "CREATE",
      area: "MATERIAL",
      entityId: saved.id,
      description: `Eigenschaften ${saved.type}`,
      ...(before ? { before: snapshotOf(before) } : {}),
      after: snapshotOf(entries.find((entry) => entry.type.toLowerCase() === typeKey))
    });
    sendData(res, entries);
  })
);

// SCOPE: global
materialProfilesRouter.delete(
  "/:type",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    const type = materialProfileTypeSchema.parse(req.params.type);
    const typeKey = type.toLowerCase();
    const row = await prisma.materialProfile.findUnique({ where: { typeKey } });
    if (!row) {
      throw new AppError("NOT_FOUND", "Für diese Materialart gibt es keine eigenen Werte.");
    }
    await prisma.materialProfile.delete({ where: { typeKey } });
    await recordAudit({
      actor: actorFromRequest(req),
      action: "DELETE",
      area: "MATERIAL",
      entityId: row.id,
      description: `Eigenschaften ${row.type} zurückgesetzt`,
      before: snapshotOf({ ...toProfile(row), builtIn: false, customized: true })
    });
    sendData(res, await currentEntries());
  })
);
