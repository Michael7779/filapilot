import {
  CustomFieldValidationError,
  validateCustomFieldValues,
  type CustomFieldValues,
  type RawCustomFieldValues
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";

export async function assertMaterialExists(materialId: string): Promise<void> {
  const material = await prisma.material.findUnique({ where: { id: materialId } });
  if (!material) {
    throw new AppError("VALIDATION_ERROR", "Unbekanntes Material.");
  }
}

// Ein herstellerspezifisches Material darf nur mit seinem eigenen Hersteller kombiniert werden;
// allgemeine Materialien (ohne Hersteller) passen zu jedem.
export async function assertMaterialMatchesManufacturer(
  materialId: string,
  manufacturerId: string
): Promise<void> {
  const material = await prisma.material.findUnique({ where: { id: materialId } });
  if (material?.manufacturerId && material.manufacturerId !== manufacturerId) {
    throw new AppError("VALIDATION_ERROR", "Das Material gehört zu einem anderen Hersteller.");
  }
}

export async function assertManufacturerExists(manufacturerId: string): Promise<void> {
  const manufacturer = await prisma.manufacturer.findUnique({ where: { id: manufacturerId } });
  if (!manufacturer) {
    throw new AppError("VALIDATION_ERROR", "Unbekannter Hersteller.");
  }
}

// Gegen die bekannten Zusatzfeld-Definitionen validieren (Whitelist der Schluessel + Typ je Definition).
export async function resolveCustomFields(raw: RawCustomFieldValues): Promise<CustomFieldValues> {
  const definitions = await prisma.customFieldDefinition.findMany({ select: { id: true, kind: true, name: true, required: true } });
  try {
    return validateCustomFieldValues(definitions, raw);
  } catch (err) {
    if (err instanceof CustomFieldValidationError) {
      throw new AppError("VALIDATION_ERROR", err.message);
    }
    throw err;
  }
}
