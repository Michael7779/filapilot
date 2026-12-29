import type { Prisma } from "@prisma/client";
import { pickMaterial } from "./materialNames.js";

// Hersteller und Materialien einer anderen Installation den eigenen zuordnen: die Kennungen sind je Installation verschieden,
// gemeinsam ist nur der Name. Fehlendes wird mit den mitgelieferten Werten angelegt.

export interface ForeignMaterial {
  name: string;
  printTempMinC: number;
  printTempMaxC: number;
  bedTempC: number | null;
  bedTempMaxC: number | null;
  densityGCm3: number | null;
  filamentDiameterMm: number;
  priceRefillCents: number | null;
  priceWithSpoolCents: number | null;
}

type Db = Pick<Prisma.TransactionClient, "manufacturer" | "material">;

export async function findManufacturerByName(db: Db, name: string): Promise<{ id: string; name: string } | null> {
  return db.manufacturer.findFirst({ where: { name: { equals: name.trim(), mode: "insensitive" } }, select: { id: true, name: true } });
}

export async function ensureManufacturer(db: Db, name: string, defaultTareWeightG: number | null = null): Promise<{ id: string; created: boolean }> {
  const existing = await findManufacturerByName(db, name);
  if (existing) {
    return { id: existing.id, created: false };
  }
  const created = await db.manufacturer.create({ data: { name: name.trim(), defaultTareWeightG }, select: { id: true } });
  return { id: created.id, created: true };
}

export async function findMaterialByName(db: Db, name: string, manufacturerId: string | null): Promise<{ id: string } | null> {
  const candidates = await db.material.findMany({
    where: { OR: [{ manufacturerId: null }, ...(manufacturerId ? [{ manufacturerId }] : [])] },
    select: { id: true, name: true, manufacturerId: true }
  });
  return pickMaterial(candidates, manufacturerId, name) ?? null;
}

// manufacturerId = null: allgemeines Material (gilt fuer jeden Hersteller)
export async function ensureMaterial(db: Db, material: ForeignMaterial, manufacturerId: string | null): Promise<{ id: string; created: boolean }> {
  const existing = await findMaterialByName(db, material.name, manufacturerId);
  if (existing) {
    return { id: existing.id, created: false };
  }
  const created = await db.material.create({
    data: {
      name: material.name.trim(),
      manufacturerId,
      printTempMinC: material.printTempMinC,
      printTempMaxC: material.printTempMaxC,
      bedTempC: material.bedTempC,
      bedTempMaxC: material.bedTempMaxC,
      densityGCm3: material.densityGCm3,
      filamentDiameterMm: material.filamentDiameterMm,
      priceRefillCents: material.priceRefillCents,
      priceWithSpoolCents: material.priceWithSpoolCents
    },
    select: { id: true }
  });
  return { id: created.id, created: true };
}
