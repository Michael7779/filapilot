import type { Prisma, User } from "@prisma/client";
import {
  accessoryKey,
  allocateWishes,
  titleFromShopUrl,
  unitPriceFromLine,
  type OrderImportAccessoryInput,
  type OrderImportAccessoryLine,
  type OrderImportAccessoryWish
} from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import type { ParsedOrderLine } from "./orderConfirmationParser.js";
import { findWisherOrThrow } from "./wishlistPeople.js";

// Zubehoer aus der Bestellbestaetigung (alles, was kein Filament ist): Vorschlag in der Vorschau, Zuordnung bei der Uebernahme.

const OPEN_ACCESSORY = { kind: "ACCESSORY", status: { not: "DONE" }, stockedAt: null, orderRef: null } as const;
const MAX_TITLE_CHARS = 120;

export async function previewAccessories(parsed: readonly ParsedOrderLine[]): Promise<{ accessoryLines: OrderImportAccessoryLine[]; accessoryWishes: OrderImportAccessoryWish[] }> {
  const wishes = await prisma.wishlistItem.findMany({
    where: OPEN_ACCESSORY,
    select: { id: true, title: true, shopUrl: true, quantity: true, inOrder: true, createdAt: true, addedByName: true },
    orderBy: { createdAt: "asc" },
    take: 500
  });
  const used = new Set<string>();
  const accessoryLines = parsed.map((line) => {
    const key = accessoryKey(line.title);
    const candidates = wishes.filter(
      (wish) => !used.has(wish.id) && [wish.title, titleFromShopUrl(wish.shopUrl ?? "")].some((name) => accessoryKey(name) === key)
    );
    const suggested = allocateWishes(candidates, line.quantity).matchedIds[0] ?? null;
    if (suggested) {
      used.add(suggested);
    }
    return {
      index: line.index,
      label: line.title,
      variantLabel: line.variant,
      quantity: line.quantity,
      lineTotalCents: line.lineTotalCents,
      unitPriceCents: unitPriceFromLine(line.lineTotalCents, line.quantity),
      gift: line.gift,
      suggestedItemId: suggested
    };
  });
  return { accessoryLines, accessoryWishes: wishes.map((wish) => ({ itemId: wish.id, title: wish.title, quantity: wish.quantity, wisherName: wish.addedByName })) };
}

export interface AccessoryContext {
  tx: Prisma.TransactionClient;
  actor: Pick<User, "id" | "username">;
  orderNumber: string;
  orderedAt: Date | null;
  manufacturerId: string | null;
}

// Den gewaehlten Wunsch belegen: nur ein offener Zubehoer-Wunsch, der nicht mehr Stueck will, als bestellt wurden
async function claimWish(context: AccessoryContext, itemId: string, input: OrderImportAccessoryInput): Promise<number> {
  const { tx, actor, orderNumber, orderedAt, manufacturerId } = context;
  const claimed = await tx.wishlistItem.updateMany({
    where: { id: itemId, ...OPEN_ACCESSORY, quantity: { lte: input.quantity } },
    data: { inOrder: true, status: "ORDERED", unitPriceCents: input.unitPriceCents, orderRef: orderNumber, orderedAt, updatedByUserId: actor.id, updatedByName: actor.username }
  });
  if (claimed.count !== 1) {
    throw new AppError("VALIDATION_ERROR", "Ein gewaehlter Zubehoer-Wunsch passt nicht (mehr) zur Bestellung.");
  }
  // In der Abrechnung nach Hersteller gruppiert: ein Wunsch ohne Hersteller gehoert jetzt zu Bambu Lab
  await tx.wishlistItem.updateMany({ where: { id: itemId, manufacturerId: null }, data: { manufacturerId } });
  const wish = await tx.wishlistItem.findUniqueOrThrow({ where: { id: itemId }, select: { quantity: true } });
  return wish.quantity;
}

export async function applyAccessory(context: AccessoryContext, input: OrderImportAccessoryInput): Promise<{ matched: number; created: number }> {
  const served = input.itemId ? await claimWish(context, input.itemId, input) : 0;
  const matched = input.itemId ? 1 : 0;
  const leftover = input.quantity - served;
  if (leftover <= 0) {
    return { matched, created: 0 };
  }
  const owner = input.forUserId ? await findWisherOrThrow(input.forUserId) : context.actor;
  await context.tx.wishlistItem.create({
    data: {
      kind: "ACCESSORY",
      title: input.title.slice(0, MAX_TITLE_CHARS),
      quantity: leftover,
      status: "ORDERED",
      inOrder: true,
      unitPriceCents: input.unitPriceCents,
      manufacturerId: context.manufacturerId,
      addedByUserId: owner.id,
      addedByName: owner.username,
      orderRef: context.orderNumber,
      orderedAt: context.orderedAt
    }
  });
  return { matched, created: 1 };
}
