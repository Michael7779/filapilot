import type { Prisma, User } from "@prisma/client";
import {
  MAX_WISHLIST_STOCK_SPOOLS,
  type BulkCreateSpoolsInput,
  type CreateWishlistStockInput,
  type WishlistStockBlockReason,
  type WishlistStockEntry,
  type WishlistStockPreview,
  type WishlistStockResult,
  type WishlistStockSkipReason
} from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { requireInventoryRole } from "./inventoryAccess.js";
import { listInventories } from "./inventoryService.js";
import { createSpoolsBulk } from "./spoolBulkService.js";

type Actor = Pick<User, "id" | "role" | "username">;

// Eine Bambu-Spule (Filament mit Spule oder Nachfuellung) wiegt im Handel 1 kg; das Anlegen kennt keinen anderen Wert.
const DEFAULT_SPOOL_WEIGHT_G = 1000;
// Wie bei "Mehrere Spulen": je Eintrag hoechstens so viele gleiche Spulen
const MAX_COUNT_PER_ENTRY = 50;

const ITEM_INCLUDE = {
  manufacturer: { select: { name: true } },
  material: { select: { name: true, manufacturerId: true, priceRefillCents: true, priceWithSpoolCents: true } }
} as const;
type StockItem = Prisma.WishlistItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

// Aus einem Wunsch laesst sich nur dann eine Spule anlegen, wenn Hersteller, Material und Farbe feststehen, die Lieferform
// festgelegt ist (Spule oder Nachfuellung) und das Material zum Hersteller passt.
function blockReasonOf(item: StockItem): WishlistStockBlockReason | null {
  if (!item.manufacturerId || !item.materialId || !item.colorName) {
    return "NO_CATALOG";
  }
  if (item.delivery === "ANY") {
    return "NO_DELIVERY";
  }
  const owner = item.material?.manufacturerId ?? null;
  return owner !== null && owner !== item.manufacturerId ? "MATERIAL_MISMATCH" : null;
}

// Preis je Spule: der Preis des Wunsches, sonst der Richtpreis des Materials passend zur Lieferform, sonst leer.
function priceOf(item: StockItem): number | null {
  const reference = item.delivery === "REFILL" ? item.material?.priceRefillCents : item.material?.priceWithSpoolCents;
  return item.unitPriceCents ?? reference ?? null;
}

// Das Lager, in das die Spulen eines Wunschstellers am ehesten gehoeren: ein Lager, in dem er Besitzer ist, sonst eines, in dem er
// bearbeiten darf - aber nur unter den Lagern, in die der anfragende Nutzer selbst schreiben darf (bei Gleichstand das erste nach Name).
async function suggestInventories(editable: readonly { id: string; name: string }[], items: readonly StockItem[]): Promise<Map<string, string>> {
  const wisherIds = [...new Set(items.map((item) => item.addedByUserId).filter((id): id is string => id !== null))];
  const suggestions = new Map<string, string>();
  if (wisherIds.length === 0 || editable.length === 0) {
    return suggestions;
  }
  const memberships = await prisma.inventoryMember.findMany({
    where: { userId: { in: wisherIds }, inventoryId: { in: editable.map((inventory) => inventory.id) }, role: { in: ["OWNER", "EDITOR"] } },
    select: { userId: true, inventoryId: true, role: true }
  });
  const position = new Map(editable.map((inventory, index) => [inventory.id, index]));
  const rank = (membership: { inventoryId: string; role: string }): number => (membership.role === "OWNER" ? 0 : 1_000_000) + (position.get(membership.inventoryId) ?? 0);
  for (const membership of [...memberships].sort((a, b) => rank(b) - rank(a))) {
    // von schlecht nach gut durchlaufen: der zuletzt gesetzte (beste) Eintrag bleibt stehen
    suggestions.set(membership.userId, membership.inventoryId);
  }
  return suggestions;
}

async function editableInventories(user: Actor): Promise<{ id: string; name: string }[]> {
  return (await listInventories(user))
    .filter((inventory) => inventory.role === "OWNER" || inventory.role === "EDITOR")
    .map((inventory) => ({ id: inventory.id, name: inventory.name }));
}

// Alle Wuensche der Bestellliste, aus denen noch keine Spulen angelegt wurden, samt Lagervorschlag.
export async function buildStockPreview(user: Actor): Promise<WishlistStockPreview> {
  const [items, inventories] = await Promise.all([
    prisma.wishlistItem.findMany({
      where: { inOrder: true, stockedAt: null, kind: "FILAMENT" },
      orderBy: { createdAt: "asc" },
      take: 500,
      include: ITEM_INCLUDE
    }),
    editableInventories(user)
  ]);
  const suggestions = await suggestInventories(inventories, items);
  const entries: WishlistStockEntry[] = items.map((item) => ({
    itemId: item.id,
    title: item.title,
    quantity: item.quantity,
    delivery: item.delivery,
    unitPriceCents: priceOf(item),
    manufacturerName: item.manufacturer?.name ?? null,
    materialName: item.material?.name ?? null,
    colorName: item.colorName,
    colorHex: item.colorHex,
    addedByName: item.addedByName,
    orderedAt: item.orderedAt?.toISOString().slice(0, 10) ?? null,
    blockReason: blockReasonOf(item),
    suggestedInventoryId: (item.addedByUserId !== null ? suggestions.get(item.addedByUserId) : undefined) ?? null
  }));
  return { entries, inventories };
}

function skipReasonOf(item: StockItem | undefined): WishlistStockSkipReason | null {
  if (!item) {
    return "NOT_FOUND";
  }
  if (!item.inOrder) {
    return "NOT_IN_ORDER";
  }
  if (item.stockedAt) {
    return "ALREADY_STOCKED";
  }
  return blockReasonOf(item);
}

// Eine Wunsch-Menge wird in Eintraege von hoechstens 50 gleichen Spulen aufgeteilt (Grenze von "Mehrere Spulen").
function bulkItemsOf(item: StockItem): BulkCreateSpoolsInput["items"] {
  const { manufacturerId, materialId, colorName } = item;
  if (!manufacturerId || !materialId || !colorName) {
    // Nicht erreichbar: anlegbar sind nur Wuensche, bei denen blockReasonOf nichts beanstandet hat
    throw new AppError("INTERNAL_ERROR", "Dem Wunsch fehlen Hersteller, Material oder Farbe.");
  }
  const parts: BulkCreateSpoolsInput["items"] = [];
  for (let left = item.quantity; left > 0; left -= MAX_COUNT_PER_ENTRY) {
    parts.push({
      manufacturerId,
      materialId,
      colorName,
      colorHex: item.colorHex,
      isRefill: item.delivery === "REFILL",
      initialWeightG: DEFAULT_SPOOL_WEIGHT_G,
      purchasePriceCents: priceOf(item),
      count: Math.min(left, MAX_COUNT_PER_ENTRY)
    });
  }
  return parts;
}

// Merkt die Wuensche vorab als angelegt vor (je Wunsch nur ein Aufruf gewinnt, auch bei gleichzeitigen Anfragen). Gibt die
// Wuensche zurueck, die dieser Aufruf wirklich bekommen hat.
async function claim(items: readonly StockItem[], claimedAt: Date, user: Actor): Promise<StockItem[]> {
  const results = await prisma.$transaction(
    items.map((item) =>
      prisma.wishlistItem.updateMany({
        where: { id: item.id, stockedAt: null },
        data: { stockedAt: claimedAt, updatedByUserId: user.id, updatedByName: user.username }
      })
    )
  );
  return items.filter((_, index) => results[index]?.count === 1);
}

interface GroupContext {
  inventory: { id: string; name: string; defaultLocation: string | null };
  purchasedAt: string | null;
  claimedAt: Date;
  user: Actor;
  actor: AuditActor;
}

// Legt die Spulen einer Gruppe (alle Wuensche fuer ein Lager) an. Scheitert das, werden die Vormerkungen zurueckgenommen, damit
// der Wunsch erneut angelegt werden kann; sonst werden die Wuensche auf "erledigt" gesetzt.
async function stockGroup(context: GroupContext, items: readonly StockItem[]): Promise<{ created: number; claimedIds: Set<string> }> {
  const claimed = await claim(items, context.claimedAt, context.user);
  if (claimed.length === 0) {
    return { created: 0, claimedIds: new Set() };
  }
  const claimedIds = claimed.map((item) => item.id);
  let createdCount = 0;
  try {
    const { ids } = await createSpoolsBulk(
      {
        inventoryId: context.inventory.id,
        location: context.inventory.defaultLocation,
        purchasedAt: context.purchasedAt,
        alreadyOpened: false,
        items: claimed.flatMap(bulkItemsOf)
      },
      context.actor
    );
    createdCount = ids.length;
  } catch (err) {
    await prisma.wishlistItem.updateMany({ where: { id: { in: claimedIds }, stockedAt: context.claimedAt }, data: { stockedAt: null } });
    throw err;
  }
  await prisma.wishlistItem.updateMany({ where: { id: { in: claimedIds } }, data: { status: "DONE" } });
  await recordAudit({
    actor: context.actor,
    action: "EVENT",
    area: "WISHLIST",
    inventory: { id: context.inventory.id, name: context.inventory.name },
    description: `${createdCount} Spulen aus der Bestellliste im Bestand angelegt (${claimed.length} Wuensche, Lager ${context.inventory.name})`
  });
  return { created: createdCount, claimedIds: new Set(claimedIds) };
}

// Waehlt aus den Eintraegen die anlegbaren aus und merkt sich fuer die uebrigen den Grund.
function classify(input: CreateWishlistStockInput, byId: ReadonlyMap<string, StockItem>): { ready: Map<string, StockItem[]>; skipped: WishlistStockResult["skipped"] } {
  const ready = new Map<string, StockItem[]>();
  const skipped: WishlistStockResult["skipped"] = [];
  for (const entry of input.entries) {
    const item = byId.get(entry.itemId);
    const reason = skipReasonOf(item);
    if (reason !== null || !item) {
      skipped.push({ itemId: entry.itemId, reason: reason ?? "NOT_FOUND" });
      continue;
    }
    ready.set(entry.inventoryId, [...(ready.get(entry.inventoryId) ?? []), item]);
  }
  return { ready, skipped };
}

// Legt aus Wuenschen der Bestellliste ungeoeffnete Spulen im gewaehlten Lager an. Die Angaben zur Spule stammen aus dem Wunsch in der
// Datenbank, nie vom Client; der Client sagt nur, welcher Wunsch in welches Lager kommt. Zuerst wird die Rolle (Bearbeiter) in ALLEN
// Ziel-Lagern geprueft, dann erst wird etwas angelegt.
export async function stockFromWishlist(user: Actor, input: CreateWishlistStockInput, actor: AuditActor): Promise<WishlistStockResult> {
  const inventoryIds = [...new Set(input.entries.map((entry) => entry.inventoryId))];
  for (const inventoryId of inventoryIds) {
    await requireInventoryRole(user, inventoryId, "EDITOR");
  }
  const items = await prisma.wishlistItem.findMany({ where: { id: { in: input.entries.map((entry) => entry.itemId) } }, include: ITEM_INCLUDE });
  const { ready, skipped } = classify(input, new Map(items.map((item) => [item.id, item])));

  const totalSpools = [...ready.values()].flat().reduce((sum, item) => sum + item.quantity, 0);
  if (totalSpools > MAX_WISHLIST_STOCK_SPOOLS) {
    throw new AppError("VALIDATION_ERROR", `Hoechstens ${MAX_WISHLIST_STOCK_SPOOLS} Spulen auf einmal.`);
  }

  const inventories = await prisma.inventory.findMany({ where: { id: { in: inventoryIds } }, select: { id: true, name: true, defaultLocation: true } });
  const claimedAt = new Date();
  let created = 0;
  let stocked = 0;
  for (const inventory of inventories) {
    const group = ready.get(inventory.id) ?? [];
    if (group.length === 0) {
      continue;
    }
    const made = await stockGroup({ inventory, purchasedAt: input.purchasedAt, claimedAt, user, actor }, group);
    created += made.created;
    stocked += made.claimedIds.size;
    // Wuensche, die ein gleichzeitiger Aufruf schneller bekommen hat
    skipped.push(...group.filter((item) => !made.claimedIds.has(item.id)).map((item) => ({ itemId: item.id, reason: "ALREADY_STOCKED" as const })));
  }
  return { created, stocked, skipped };
}
