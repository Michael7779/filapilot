import { Router } from "express";
import path from "node:path";
import { updateSettingsInputSchema, type UpdateSettingsInput } from "@filapilot/shared";
import { env } from "../env.js";
import { prisma } from "../prisma.js";
import { sendData, AppError } from "../lib/apiResult.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { assertSuperAdmin, requireAuth, requirePasswordAlreadyChanged, requireRole } from "../middleware/auth.js";
import { getSettings, updateSettings } from "../services/settingsService.js";
import { createBackup } from "../services/backupService.js";
import { clearBackupFailure } from "../services/backupStatusService.js";
import { sendTestEmail } from "../services/mailService.js";
import { getAuthenticatedUser } from "../middleware/auth.js";
import { settingsSnapshot } from "../lib/auditSnapshots.js";
import { actorFromRequest, recordAudit, recordUpdate } from "../services/auditService.js";

export const settingsRouter = Router();

const requireAdmin = [requireAuth, requirePasswordAlreadyChanged, requireRole("ADMIN")] as const;

async function assertManufacturerExists(manufacturerId: string | null | undefined): Promise<void> {
  if (manufacturerId == null) {
    return;
  }
  const manufacturer = await prisma.manufacturer.findUnique({ where: { id: manufacturerId } });
  if (!manufacturer) {
    throw new AppError("VALIDATION_ERROR", "Unbekannter Hersteller.");
  }
}

// Diese Felder darf nur ein Super-Admin aendern: ueber den Mailserver liesse sich sein Reset-Link abfangen, ueber die
// Sicherungs-Einstellungen liessen sich Sicherungen abschalten oder wegraeumen.
const SUPER_ADMIN_SETTINGS = ["smtp", "backupEnabled", "backupRetentionCount", "backupFolderPath"] as const;

// Nur der eingebundene Sicherungsordner (und Unterordner davon) ueberlebt ein Update - alles andere laege im Container.
function assertFolderIsMounted(folder: string): void {
  const relative = path.relative(path.resolve(env.BACKUP_FOLDER_PATH), path.resolve(folder));
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new AppError("VALIDATION_ERROR", `Der Sicherungsordner muss ${env.BACKUP_FOLDER_PATH} oder ein Unterordner davon sein.`);
  }
}

function assertMayChange(req: Parameters<typeof assertSuperAdmin>[0], input: UpdateSettingsInput): void {
  if (SUPER_ADMIN_SETTINGS.some((field) => input[field] !== undefined)) {
    assertSuperAdmin(req);
  }
  if (input.backupFolderPath !== undefined) {
    assertFolderIsMounted(input.backupFolderPath);
  }
}

// SCOPE: global
settingsRouter.get(
  "/",
  ...requireAdmin,
  asyncHandler(async (_req, res) => {
    sendData(res, await getSettings());
  })
);

// Threat-Model: Ein Nutzer ohne Admin-Rolle koennte versuchen, SMTP-Zugangsdaten, den Backup-Pfad oder den
// Standard-Hersteller zu aendern. Serverseitig erzwungen: requireRole("ADMIN"); defaultManufacturerId wird per
// Zod als UUID oder null geprueft und zusaetzlich gegen die DB aufgeloest (kein stiller Erfolg mit einer
// erfundenen ID). Negativ-Tests: Nutzer mit Rolle USER erhaelt 403, unbekannte manufacturerId ergibt 400.
// SCOPE: global
settingsRouter.patch("/", ...requireAdmin, async (req, res, next) => {
  try {
    const input = updateSettingsInputSchema.parse(req.body);
    assertMayChange(req, input);
    await assertManufacturerExists(input.defaultManufacturerId);
    const before = await getSettings();
    const updated = await updateSettings(input);
    // Das SMTP-Passwort ist ein Geheimnis: nie im Protokoll, nur dass es gesetzt wurde.
    await recordUpdate({
      actor: actorFromRequest(req),
      area: "SETTINGS",
      description: "Einstellungen",
      before: settingsSnapshot(before),
      after: {
        ...settingsSnapshot(updated),
        ...(input.smtp?.password ? { smtpPasswordChanged: true } : {})
      }
    });
    sendData(res, updated);
  } catch (err) {
    next(err);
  }
});

// SCOPE: global
settingsRouter.post("/backup", ...requireAdmin, async (req, res, next) => {
  try {
    const timestamp = await createBackup();
    await clearBackupFailure();
    await recordAudit({
      actor: actorFromRequest(req),
      action: "EVENT",
      area: "BACKUP",
      entityId: timestamp,
      description: `Sicherung erstellt (${timestamp})`
    });
    sendData(res, { timestamp }, 201);
  } catch (err) {
    next(err);
  }
});

// Threat-Model: Ein Nutzer ohne Admin-Rolle koennte den Server als Mail-Relay missbrauchen. Serverseitig
// erzwungen: requireRole("ADMIN"); die Test-Mail geht nur an die eigene Adresse des angemeldeten Admins,
// nie an einen frei waehlbaren Empfaenger. Negativ-Tests: kein Cookie -> 401, USER -> 403.
// SCOPE: global
settingsRouter.post(
  "/smtp-test",
  ...requireAdmin,
  asyncHandler(async (req, res) => {
    sendData(res, await sendTestEmail(getAuthenticatedUser(req).email));
  })
);
