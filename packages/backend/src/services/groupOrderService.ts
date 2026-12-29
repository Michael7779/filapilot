import type { PeerConnection, User } from "@prisma/client";
import {
  manufacturerSchema,
  materialSchema,
  sizzleProductLabel,
  sizzleProductSchema,
  sizzleWishSchema,
  wishlistItemSchema,
  type BulkCreateSpoolsInput,
  type Manufacturer,
  type Material,
  type SendResult,
  type SendWishesInput,
  type SendWishesPreview,
  type TakeoverInput,
  type TakeoverResult,
  type WishlistItem,
  type WishlistStockBlockReason
} from "@filapilot/shared";
import { z } from "zod";
import { AppError } from "../lib/apiResult.js";
import { logger } from "../logger.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { ensureManufacturer, ensureMaterial, findManufacturerByName, findMaterialByName } from "./catalogMatch.js";
import { requireInventoryRole } from "./inventoryAccess.js";
import { peerJson } from "./peerClient.js";
import { toPublicProduct } from "./sizzleCatalogService.js";
import { createSpoolsBulk } from "./spoolBulkService.js";

type Actor = Pick<User, "id" | "role" | "username">;

// Eine Spule im Handel wiegt 1 kg (wie beim Anlegen aus der eigenen Bestellliste)
const DEFAULT_SPOOL_WEIGHT_G = 1000;
const MAX_COUNT_PER_ENTRY = 50;
const MAX_SPOOLS = 200;

const remoteBase = (user: Actor): string => `/api/peer/v1/as/${user.id}`;

async function remoteCatalog(connection: PeerConnection, user: Actor): Promise<{ manufacturers: Manufacturer[]; materials: Material[] }> {
  const base = remoteBase(user);
  const [manufacturers, materials] = await Promise.all([
    peerJson(connection, { method: "GET", path: `${base}/manufacturers` }, z.array(manufacturerSchema)),
    peerJson(connection, { method: "GET", path: `${base}/materials` }, z.array(materialSchema))
  ]);
  return { manufacturers, materials };
}

// Nur eigene Wuensche (Admins: alle), noch offen und noch nicht in einer Bestellung
async function ownWishes(user: Actor, itemIds: string[]) {
  const items = await prisma.wishlistItem.findMany({
    where: { id: { in: itemIds }, ...(user.role === "ADMIN" ? {} : { addedByUserId: user.id }) },
    include: { manufacturer: { select: { name: true } }, material: { select: { name: true } } }
  });
  if (items.length !== new Set(itemIds).size) {
    throw new AppError("NOT_FOUND", "Mindestens ein Wunsch gehört nicht dir oder ist nicht mehr da.");
  }
  return items;
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

// Vorschau: welcher Hersteller und welches Material beim Gastgeber zu den eigenen Namen passen.
export async function previewSendWishes(connection: PeerConnection, user: Actor, itemIds: string[]): Promise<SendWishesPreview> {
  const items = await ownWishes(user, itemIds);
  const { manufacturers, materials } = await remoteCatalog(connection, user);
  const entries = items.map((item) => {
    const manufacturer = manufacturers.find((entry) => item.manufacturer && sameName(entry.name, item.manufacturer.name));
    const candidates = materials.filter((entry) => entry.manufacturerId === null || entry.manufacturerId === manufacturer?.id);
    const material = item.material
      ? (candidates.find((entry) => entry.manufacturerId !== null && sameName(entry.name, item.material?.name ?? "")) ??
        candidates.find((entry) => sameName(entry.name, item.material?.name ?? "")))
      : undefined;
    return {
      itemId: item.id,
      title: item.title,
      quantity: item.quantity,
      isFilament: item.kind === "FILAMENT",
      manufacturerName: item.manufacturer?.name ?? null,
      materialName: item.material?.name ?? null,
      remoteManufacturerId: manufacturer?.id ?? null,
      remoteMaterialId: material?.id ?? null
    };
  });
  return { entries, manufacturers, materials };
}

function errorText(err: unknown): string {
  if (err instanceof AppError) {
    return err.message;
  }
  logger.error("Wunsch konnte nicht in die Sammelbestellung geschickt werden", { err });
  return "Es ist ein unerwarteter Fehler aufgetreten.";
}

// Die Wuensche wandern zum Gastgeber; jeder wird hier erst entfernt, wenn er dort angelegt ist.
export async function sendWishes(connection: PeerConnection, user: Actor, input: SendWishesInput, actor: AuditActor): Promise<SendResult> {
  const items = await ownWishes(user, input.entries.map((entry) => entry.itemId));
  const refs = new Map(input.entries.map((entry) => [entry.itemId, entry]));
  const result: SendResult = { sent: 0, failed: [] };
  for (const item of items) {
    const ref = refs.get(item.id);
    const filament = item.kind === "FILAMENT";
    try {
      await peerJson(
        connection,
        {
          method: "POST",
          path: `${remoteBase(user)}/wishlist`,
          json: {
            title: item.title,
            note: item.note,
            quantity: item.quantity,
            delivery: item.delivery,
            kind: item.kind,
            shopUrl: item.shopUrl,
            manufacturerId: filament ? (ref?.manufacturerId ?? null) : null,
            materialId: filament ? (ref?.materialId ?? null) : null,
            colorName: item.colorName,
            colorHex: item.colorHex
          }
        },
        wishlistItemSchema
      );
    } catch (err) {
      result.failed.push({ title: item.title, message: errorText(err) });
      continue;
    }
    await prisma.wishlistItem.delete({ where: { id: item.id } });
    result.sent += 1;
  }
  if (result.sent > 0) {
    await recordAudit({ actor, action: "EVENT", area: "WISHLIST", description: `${result.sent} Wünsche in die Sammelbestellung bei „${connection.name}“ geschickt` });
  }
  return result;
}

export async function sendSizzleWishes(connection: PeerConnection, user: Actor, wishIds: string[], actor: AuditActor): Promise<SendResult> {
  const wishes = await prisma.sizzleWish.findMany({
    where: { id: { in: wishIds }, ...(user.role === "ADMIN" ? {} : { addedByUserId: user.id }) },
    include: { product: true }
  });
  if (wishes.length !== new Set(wishIds).size) {
    throw new AppError("NOT_FOUND", "Mindestens ein Wunsch gehört nicht dir oder ist nicht mehr da.");
  }
  // Gemeinsam ist den Installationen die Seite im Shop samt Variante; die Kennungen sind je Installation verschieden
  const catalog = await peerJson(
    connection,
    { method: "GET", path: `${remoteBase(user)}/sizzle/products` },
    z.object({ products: z.array(sizzleProductSchema.pick({ id: true, url: true, variantTitle: true })) })
  );
  const keyOf = (url: string, variantTitle: string | null): string => `${url.split("?")[0]}|${variantTitle ?? ""}`;
  const remoteByVariant = new Map(catalog.products.map((product) => [keyOf(product.url, product.variantTitle), product.id]));
  const result: SendResult = { sent: 0, failed: [] };
  for (const wish of wishes) {
    const title = sizzleProductLabel(wish.product);
    const own = toPublicProduct(wish.product);
    const productId = remoteByVariant.get(keyOf(own.url, own.variantTitle));
    if (!productId) {
      result.failed.push({ title, message: "Der Gastgeber kennt dieses Produkt noch nicht. Er kann seinen Katalog aktualisieren." });
      continue;
    }
    try {
      await peerJson(
        connection,
        { method: "POST", path: `${remoteBase(user)}/sizzle/wishes`, json: { productId, quantity: wish.quantity, note: wish.note } },
        sizzleWishSchema
      );
    } catch (err) {
      result.failed.push({ title, message: errorText(err) });
      continue;
    }
    await prisma.sizzleWish.delete({ where: { id: wish.id } });
    result.sent += 1;
  }
  if (result.sent > 0) {
    await recordAudit({ actor, action: "EVENT", area: "SIZZLE", description: `${result.sent} Wünsche in die Sammelbestellung bei „${connection.name}“ geschickt` });
  }
  return result;
}

interface Takeable {
  item: WishlistItem;
  manufacturer: Manufacturer;
  material: Material;
}

function blockReasonOf(item: WishlistItem, manufacturer: Manufacturer | undefined, material: Material | undefined): WishlistStockBlockReason | null {
  if (!manufacturer || !material || !item.colorName) {
    return "NO_CATALOG";
  }
  if (item.delivery === "ANY") {
    return "NO_DELIVERY";
  }
  return material.manufacturerId !== null && material.manufacturerId !== manufacturer.id ? "MATERIAL_MISMATCH" : null;
}

// Eigene Artikel der Bestellliste des Gastgebers, die noch niemand uebernommen hat
async function takeableItems(connection: PeerConnection, user: Actor, itemIds: string[]): Promise<{ ready: Takeable[]; skipped: TakeoverResult["skipped"] }> {
  const base = remoteBase(user);
  const me = await peerJson(connection, { method: "GET", path: `${base}/me` }, z.object({ userId: z.string().uuid() }));
  const items = await peerJson(connection, { method: "GET", path: `${base}/wishlist` }, z.array(wishlistItemSchema));
  const { manufacturers, materials } = await remoteCatalog(connection, user);
  const wanted = new Set(itemIds);
  const ready: Takeable[] = [];
  const skipped: TakeoverResult["skipped"] = [];
  for (const item of items.filter((entry) => wanted.has(entry.id))) {
    const manufacturer = manufacturers.find((entry) => entry.id === item.manufacturerId);
    const material = materials.find((entry) => entry.id === item.materialId);
    const mine = item.addedByUserId === me.userId && item.kind === "FILAMENT" && item.inOrder && !item.stockedAt;
    const reason = mine ? blockReasonOf(item, manufacturer, material) : "NOT_AVAILABLE";
    if (reason !== null || !manufacturer || !material) {
      skipped.push({ title: item.title, reason: reason ?? "NO_CATALOG" });
      continue;
    }
    ready.push({ item, manufacturer, material });
  }
  return { ready, skipped };
}

async function localSpoolItems(takeable: Takeable[]): Promise<BulkCreateSpoolsInput["items"]> {
  const items: BulkCreateSpoolsInput["items"] = [];
  for (const { item, manufacturer, material } of takeable) {
    const localManufacturer = await ensureManufacturer(prisma, manufacturer.name, manufacturer.defaultTareWeightG);
    const localMaterial = await ensureMaterial(prisma, material, material.manufacturerId === null ? null : localManufacturer.id);
    const reference = item.delivery === "REFILL" ? material.priceRefillCents : material.priceWithSpoolCents;
    for (let left = item.quantity; left > 0; left -= MAX_COUNT_PER_ENTRY) {
      items.push({
        manufacturerId: localManufacturer.id,
        materialId: localMaterial.id,
        colorName: item.colorName ?? "",
        colorHex: item.colorHex,
        isRefill: item.delivery === "REFILL",
        initialWeightG: DEFAULT_SPOOL_WEIGHT_G,
        purchasePriceCents: item.unitPriceCents ?? reference,
        count: Math.min(left, MAX_COUNT_PER_ENTRY)
      });
    }
  }
  return items;
}

// Legt die eigenen Artikel als ungeoeffnete Spulen im eigenen Lager an. Zuerst merkt der Gastgeber sie als uebernommen vor, damit
// nichts doppelt angelegt wird; scheitert das Anlegen hier, wird die Vormerkung zurueckgenommen.
export async function takeoverFromHost(connection: PeerConnection, user: Actor, input: TakeoverInput, actor: AuditActor): Promise<TakeoverResult> {
  await requireInventoryRole(user, input.inventoryId, "EDITOR");
  const { ready, skipped } = await takeableItems(connection, user, input.itemIds);
  if (ready.reduce((sum, entry) => sum + entry.item.quantity, 0) > MAX_SPOOLS) {
    throw new AppError("VALIDATION_ERROR", `Höchstens ${MAX_SPOOLS} Spulen auf einmal.`);
  }
  if (ready.length === 0) {
    return { created: 0, stocked: 0, skipped };
  }
  const base = remoteBase(user);
  const idList = z.object({ ids: z.array(z.string().uuid()) });
  const claimed = await peerJson(connection, { method: "POST", path: `${base}/wishlist/taken`, json: { ids: ready.map((entry) => entry.item.id) } }, idList);
  const mine = ready.filter((entry) => claimed.ids.includes(entry.item.id));
  skipped.push(...ready.filter((entry) => !claimed.ids.includes(entry.item.id)).map((entry) => ({ title: entry.item.title, reason: "NOT_AVAILABLE" as const })));
  if (mine.length === 0) {
    return { created: 0, stocked: 0, skipped };
  }
  try {
    const inventory = await prisma.inventory.findUniqueOrThrow({ where: { id: input.inventoryId }, select: { defaultLocation: true } });
    const { ids } = await createSpoolsBulk(
      {
        inventoryId: input.inventoryId,
        location: inventory.defaultLocation,
        purchasedAt: input.purchasedAt,
        alreadyOpened: false,
        items: await localSpoolItems(mine)
      },
      actor
    );
    return { created: ids.length, stocked: mine.length, skipped };
  } catch (err) {
    await peerJson(connection, { method: "POST", path: `${base}/wishlist/release`, json: { ids: claimed.ids } }, idList).catch((release: unknown) => {
      logger.warn("Vormerkung beim Gastgeber konnte nicht zurückgenommen werden", { connectionId: connection.id, err: release });
    });
    throw err;
  }
}
