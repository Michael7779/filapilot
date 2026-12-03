import type {
  Inventory as PrismaInventory,
  Manufacturer as PrismaManufacturer,
  Material as PrismaMaterial,
  Printer as PrismaPrinter,
  Spool as PrismaSpool,
  User as PrismaUser
} from "@prisma/client";
import type { Settings } from "@filapilot/shared";
import type { Snapshot } from "../services/auditService.js";

// Momentaufnahmen fuer das Aenderungsprotokoll. Bewusst explizit Feld fuer Feld und in lesbarer Form
// (Namen statt IDs): niemals passwordHash, resetToken, Drucker-Zugangscode oder SMTP-Passwort.

export function spoolSnapshot(
  spool: PrismaSpool & { material: PrismaMaterial; manufacturer: PrismaManufacturer; inventory?: PrismaInventory | null }
): Snapshot {
  return {
    inventoryName: spool.inventory?.name ?? null,
    manufacturerName: spool.manufacturer.name,
    materialName: spool.material.name,
    colorName: spool.colorName,
    colorHex: spool.colorHex,
    colorHex2: spool.colorHex2,
    initialWeightG: spool.initialWeightG,
    remainingWeightG: spool.remainingWeightG,
    tareWeightG: spool.tareWeightG,
    location: spool.location,
    note: spool.note,
    purchasePriceCents: spool.purchasePriceCents,
    isRefill: spool.isRefill
  };
}

export function describeSpool(
  spool: PrismaSpool & { material: PrismaMaterial; manufacturer: PrismaManufacturer }
): string {
  return `${spool.manufacturer.name} ${spool.material.name} ${spool.colorName}`;
}

export function materialSnapshot(material: PrismaMaterial, manufacturerName: string | null): Snapshot {
  return {
    name: material.name,
    manufacturerName,
    printTempMinC: material.printTempMinC,
    printTempMaxC: material.printTempMaxC,
    bedTempC: material.bedTempC,
    bedTempMaxC: material.bedTempMaxC,
    densityGCm3: material.densityGCm3,
    filamentDiameterMm: material.filamentDiameterMm,
    priceRefillCents: material.priceRefillCents,
    priceWithSpoolCents: material.priceWithSpoolCents
  };
}

export function manufacturerSnapshot(manufacturer: PrismaManufacturer): Snapshot {
  return { name: manufacturer.name, defaultTareWeightG: manufacturer.defaultTareWeightG };
}

export function printerSnapshot(
  printer: PrismaPrinter & { inventory?: { name: string } | null }
): Snapshot {
  return {
    name: printer.name,
    connectionMode: printer.connectionMode,
    ipAddress: printer.ipAddress,
    cameraIpAddress: printer.cameraIpAddress,
    serialNumber: printer.serialNumber,
    syncMode: printer.syncMode,
    syncIntervalSeconds: printer.syncIntervalSeconds,
    // Mit dem Lagernamen wird auch ein Verschieben in ein anderes Lager als Aenderung im Protokoll sichtbar.
    ...(printer.inventory ? { lager: printer.inventory.name } : {})
  };
}

export function userSnapshot(user: PrismaUser): Snapshot {
  return {
    username: user.username,
    email: user.email,
    role: user.role,
    isSuperAdmin: user.isSuperAdmin,
    canUseFilament: user.canUseFilament,
    canUseSizzle: user.canUseSizzle
  };
}

export function settingsSnapshot(settings: Settings): Snapshot {
  return {
    photoUploadEnabled: settings.photoUploadEnabled,
    defaultPrinterSyncIntervalSeconds: settings.defaultPrinterSyncIntervalSeconds,
    backupEnabled: settings.backupEnabled,
    backupRetentionCount: settings.backupRetentionCount,
    auditRetentionMonths: settings.auditRetentionMonths,
    bambuAutoSyncMinutes: settings.bambuAutoSyncMinutes,
    sessionExpiryDays: settings.sessionExpiryDays,
    backupFolderPath: settings.backupFolderPath,
    defaultManufacturerId: settings.defaultManufacturerId,
    smtpHost: settings.smtp?.host ?? null,
    smtpPort: settings.smtp?.port ?? null,
    smtpSecure: settings.smtp?.secure ?? null,
    smtpUsername: settings.smtp?.username ?? null,
    smtpFromAddress: settings.smtp?.fromAddress ?? null
  };
}
