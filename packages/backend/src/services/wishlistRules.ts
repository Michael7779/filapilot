import {
  wishlistKindViolation,
  type BulkUpdateWishlistInput,
  type UpdateWishlistItemInput,
  type WishlistItem
} from "@filapilot/shared";
import { prisma } from "../prisma.js";
import { AppError } from "../lib/apiResult.js";
import { findWisherOrThrow } from "./wishlistPeople.js";

export const WISHLIST_INCLUDE = { manufacturer: { select: { name: true } }, material: { select: { name: true } } } as const;

export interface WishlistRow {
  id: string;
  kind: WishlistItem["kind"];
  shopUrl: string | null;
  title: string;
  note: string | null;
  quantity: number;
  status: string;
  delivery: string;
  stockedAt: Date | null;
  inOrder: boolean;
  unitPriceCents: number | null;
  manufacturerId: string | null;
  manufacturer: { name: string } | null;
  materialId: string | null;
  material: { name: string } | null;
  colorName: string | null;
  colorHex: string | null;
  addedByUserId: string | null;
  addedByName: string;
  createdAt: Date;
  updatedByName: string | null;
  updatedAt: Date;
}

export function toPublic(row: WishlistRow): WishlistItem {
  return {
    id: row.id,
    kind: row.kind,
    shopUrl: row.shopUrl,
    title: row.title,
    note: row.note,
    quantity: row.quantity,
    status: row.status as WishlistItem["status"],
    delivery: row.delivery as WishlistItem["delivery"],
    stockedAt: row.stockedAt,
    inOrder: row.inOrder,
    unitPriceCents: row.unitPriceCents,
    manufacturerId: row.manufacturerId,
    manufacturerName: row.manufacturer?.name ?? null,
    materialId: row.materialId,
    materialName: row.material?.name ?? null,
    colorName: row.colorName,
    colorHex: row.colorHex,
    addedByUserId: row.addedByUserId,
    addedByName: row.addedByName,
    createdAt: row.createdAt,
    updatedByName: row.updatedByName,
    updatedAt: row.updatedAt
  };
}

export function describeItem(row: { title: string; quantity: number }): string {
  return row.quantity > 1 ? `${row.quantity}x ${row.title}` : row.title;
}

export function contentSnapshot(row: WishlistRow): Record<string, unknown> {
  return {
    kind: row.kind,
    shopUrl: row.shopUrl,
    title: row.title,
    note: row.note,
    quantity: row.quantity,
    status: row.status,
    delivery: row.delivery,
    inOrder: row.inOrder,
    unitPriceCents: row.unitPriceCents,
    manufacturerName: row.manufacturer?.name ?? null,
    materialName: row.material?.name ?? null,
    colorName: row.colorName,
    addedByName: row.addedByName
  };
}

// Die Person, fuer die ein Wunsch gelten soll, als Datenbankfelder - der Name kommt aus der Datenbank, nie vom Client
export async function wisherFields(userId: string | undefined): Promise<{ addedByName: string } | Record<string, never>> {
  return userId ? { addedByName: (await findWisherOrThrow(userId)).username } : {};
}

// Artikel eines Gasts aus einer verbundenen Installation, die er noch nicht in sein eigenes Lager uebernommen hat
export const AWAITING_GUEST = { inOrder: true, stockedAt: null, addedByUser: { is: { isGuest: true } } } as const;

export async function findItemOrThrow(id: string): Promise<WishlistRow> {
  const item = await prisma.wishlistItem.findUnique({ where: { id }, include: WISHLIST_INCLUDE });
  if (!item) {
    throw new AppError("NOT_FOUND", "Eintrag wurde nicht gefunden.");
  }
  return item;
}

// Ein Verweis auf Hersteller/Material ist rein informativ (Hinweis, kein Zwang wie bei einer echten Spule) -
// er muss aber tatsaechlich existieren, sonst koennte die Anzeige spaeter ins Leere zeigen.
export async function assertCatalogRefsExist(manufacturerId?: string | null, materialId?: string | null): Promise<void> {
  if (manufacturerId) {
    const manufacturer = await prisma.manufacturer.findUnique({ where: { id: manufacturerId } });
    if (!manufacturer) {
      throw new AppError("VALIDATION_ERROR", "Unbekannter Hersteller.");
    }
  }
  if (materialId) {
    const material = await prisma.material.findUnique({ where: { id: materialId } });
    if (!material) {
      throw new AppError("VALIDATION_ERROR", "Unbekanntes Material.");
    }
  }
}

// Die Bestellliste braucht eine festgelegte Lieferform: Spule und Nachfuellung sind verschiedene Ware zu verschiedenen
// Preisen. Abgelehnt wird der WECHSEL - ein Wunsch auf "egal" kommt nicht in die Bestellliste, und ein Wunsch in der
// Bestellliste wird nicht zurueck auf "egal" gestellt. Altbestand (schon in der Bestellliste, vor der Lieferform angelegt)
// bleibt dadurch normal bearbeitbar, solange sich daran nichts aendert.
export function assertDeliveryDecided(before: WishlistRow, input: UpdateWishlistItemInput): void {
  if ((input.kind ?? before.kind) === "ACCESSORY") {
    return;
  }
  const becomesFilament = before.kind === "ACCESSORY";
  const nextInOrder = input.inOrder ?? before.inOrder;
  const nextDelivery = input.delivery ?? before.delivery;
  const joinsOrder = input.inOrder === true && !before.inOrder;
  const resetsToAny = input.delivery === "ANY" && before.delivery !== "ANY";
  if (nextInOrder && nextDelivery === "ANY" && (joinsOrder || resetsToAny || becomesFilament)) {
    throw new AppError("VALIDATION_ERROR", "Bitte zuerst festlegen, ob es Filament mit Spule oder eine Nachfüllung sein soll.");
  }
}

export function assertKindFits(wish: Parameters<typeof wishlistKindViolation>[0]): void {
  const violation = wishlistKindViolation(wish);
  if (violation) {
    throw new AppError("VALIDATION_ERROR", violation);
  }
}

// Der Stand nach einer Aenderung: nicht mitgeschickte Felder bleiben, wie sie sind (null heisst "entfernen").
// Wird geaendert, worauf sich der Wunsch im Shop bezieht, gilt die bisherige Beobachtung (ausverkauft gesehen) nicht mehr.
export const SHOP_TARGET_FIELDS = ["kind", "shopUrl", "manufacturerId", "materialId", "colorName", "delivery"] as const;

export function changesShopTarget(input: Record<string, unknown>): boolean {
  return SHOP_TARGET_FIELDS.some((field) => input[field] !== undefined);
}

export function assertUpdateFitsKind(before: WishlistRow, input: UpdateWishlistItemInput): void {
  const next = <T>(value: T | undefined, current: T): T => (value === undefined ? current : value);
  assertKindFits({
    kind: next(input.kind, before.kind),
    shopUrl: next(input.shopUrl, before.shopUrl),
    materialId: next(input.materialId, before.materialId),
    colorName: next(input.colorName, before.colorName),
    colorHex: next(input.colorHex, before.colorHex),
    delivery: next<string>(input.delivery, before.delivery)
  });
}

// Sammel-Route: Wuensche auf "egal" duerfen nur mit einer mitgeschickten Lieferform in die Bestellliste (alles oder nichts).
export async function assertBulkDeliveryDecided(input: BulkUpdateWishlistInput): Promise<void> {
  if (input.delivery !== undefined && (await prisma.wishlistItem.count({ where: { id: { in: input.ids }, kind: "ACCESSORY" } })) > 0) {
    throw new AppError("VALIDATION_ERROR", "Zubehör hat keine Lieferform (Spule oder Nachfüllung).");
  }
  if (input.inOrder !== true || input.delivery !== undefined) {
    return;
  }
  const undecided = await prisma.wishlistItem.count({ where: { id: { in: input.ids }, kind: "FILAMENT", delivery: "ANY", inOrder: false } });
  if (undecided > 0) {
    throw new AppError("VALIDATION_ERROR", "Bitte zuerst festlegen, ob es Filament mit Spule oder eine Nachfüllung sein soll.");
  }
}

export function describeBulkChanges(input: BulkUpdateWishlistInput): string[] {
  const changes: string[] = [];
  if (input.status) {
    changes.push(`Status ${input.status}`);
  }
  if (input.inOrder !== undefined) {
    changes.push(input.inOrder ? "in die Bestellliste" : "aus der Bestellliste");
  }
  if (input.unitPriceCents !== undefined) {
    changes.push("Preis");
  }
  if (input.delivery) {
    changes.push(input.delivery === "REFILL" ? "Nachfüllung" : "mit Spule");
  }
  return changes;
}
