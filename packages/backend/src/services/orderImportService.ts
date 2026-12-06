import type { Prisma, User } from "@prisma/client";
import {
  allocateWishes,
  BAMBU_MANUFACTURER_NAME,
  getColorPresets,
  parseShopVariantName,
  shopColorKey,
  unitPriceFromLine,
  type OrderImportColorOption,
  type OrderImportInput,
  type OrderImportPreview,
  type OrderImportPreviewLine,
  type OrderImportProblem,
  type OrderImportResult,
  type WishlistChosenDelivery
} from "@filapilot/shared";
import { AppError } from "../lib/apiResult.js";
import { prisma } from "../prisma.js";
import { recordAudit, type AuditActor } from "./auditService.js";
import { parseOrderConfirmation, type ParsedOrderLine } from "./orderConfirmationParser.js";

type Actor = Pick<User, "id" | "role" | "username">;

// Threat-Model (siehe docs/requirements/wishlist.md): Die Mail ist fremder Inhalt und wird nur gelesen (orderConfirmationParser). Aus der
// Vorschau wird nichts gespeichert. Bei der Uebernahme vertraut der Server dem Client nur bei dem, was dieser entscheiden darf (Material,
// Farbe, Menge, Lieferform, Preis, "fuer wen"); welche Wuensche zur Position gehoeren, berechnet der Server selbst aus der Datenbank. Jeder
// Wunsch wird mit einer bedingten Aenderung (orderRef leer) belegt, sodass er auch bei gleichzeitigen Uebernahmen nur einer Bestellung dient;
// dieselbe Bestellnummer wird unter einer Sperre nur einmal uebernommen (409).

// Englische Grundfarben der Bestaetigung ("Yellow(30402)") -> deutscher Farbname der Stammdaten
const ENGLISH_COLORS: Readonly<Record<string, string>> = {
  black: "Schwarz",
  white: "Weiß",
  yellow: "Gelb",
  red: "Rot",
  blue: "Blau",
  green: "Grün",
  orange: "Orange",
  gray: "Grau",
  grey: "Grau",
  brown: "Braun",
  pink: "Rosa",
  purple: "Lila",
  silver: "Silber",
  gold: "Gold"
};

const MAX_TITLE_CHARS = 120;

function presetsOf(materialName: string): OrderImportColorOption[] {
  return getColorPresets(BAMBU_MANUFACTURER_NAME, materialName).map((preset) => ({ name: preset.name, hex: preset.hex }));
}

// Findet die Farbe der Stammdaten zu einer Angabe der Bestaetigung (deutsch wie im Shop oder eine englische Grundfarbe).
export function resolveOrderColor(options: readonly OrderImportColorOption[], label: string | null): OrderImportColorOption | null {
  if (!label) {
    return null;
  }
  const keys = [shopColorKey(label)];
  const german = Object.hasOwn(ENGLISH_COLORS, label.trim().toLowerCase()) ? ENGLISH_COLORS[label.trim().toLowerCase()] : undefined;
  if (german) {
    keys.push(shopColorKey(german));
  }
  return options.find((option) => keys.includes(shopColorKey(option.name))) ?? null;
}

const WISH_SELECT = { id: true, materialId: true, colorName: true, delivery: true, quantity: true, inOrder: true, createdAt: true, addedByName: true } as const;
type CandidateWish = Prisma.WishlistItemGetPayload<{ select: typeof WISH_SELECT }>;

async function openWishes(db: Prisma.TransactionClient | typeof prisma, materialIds: readonly string[]): Promise<CandidateWish[]> {
  return db.wishlistItem.findMany({
    where: { materialId: { in: [...materialIds] }, status: { not: "DONE" }, stockedAt: null, orderRef: null },
    select: WISH_SELECT
  });
}

// Wuensche, die eine Position erfuellen koennen: gleiches Material, gleiche Farbe, passende Lieferform ("egal" passt zu jeder)
function candidatesFor(wishes: readonly CandidateWish[], used: ReadonlySet<string>, materialId: string, colorName: string, delivery: WishlistChosenDelivery): CandidateWish[] {
  const key = shopColorKey(colorName);
  return wishes.filter(
    (wish) => !used.has(wish.id) && wish.materialId === materialId && wish.colorName !== null && shopColorKey(wish.colorName) === key && (wish.delivery === "ANY" || wish.delivery === delivery)
  );
}

interface PreviewContext {
  materials: Map<string, { id: string; name: string }>;
  wishes: CandidateWish[];
  used: Set<string>;
}

function previewLine(line: ParsedOrderLine, context: PreviewContext): OrderImportPreviewLine | null {
  const material = context.materials.get(line.title.trim().toLowerCase());
  if (!material) {
    return null;
  }
  const variant = parseShopVariantName(line.variant);
  const options = presetsOf(material.name);
  const color = resolveOrderColor(options, variant.color);
  const delivery = variant.delivery;
  const problems: OrderImportProblem[] = [];
  if (!color) {
    problems.push("NO_COLOR");
  }
  if (!delivery) {
    problems.push("NO_DELIVERY");
  }
  let matches: OrderImportPreviewLine["matches"] = [];
  let leftover = line.quantity;
  if (color && delivery) {
    const candidates = candidatesFor(context.wishes, context.used, material.id, color.name, delivery);
    const allocation = allocateWishes(candidates, line.quantity);
    for (const id of allocation.matchedIds) {
      context.used.add(id);
    }
    matches = candidates.filter((wish) => allocation.matchedIds.includes(wish.id)).map((wish) => ({ itemId: wish.id, wisherName: wish.addedByName, quantity: wish.quantity }));
    leftover = allocation.leftover;
  }
  return {
    index: line.index,
    materialLabel: line.title,
    quantity: line.quantity,
    variantLabel: line.variant,
    lineTotalCents: line.lineTotalCents,
    unitPriceCents: unitPriceFromLine(line.lineTotalCents, line.quantity),
    materialId: material.id,
    materialName: material.name,
    colorName: color?.name ?? null,
    colorHex: color?.hex ?? null,
    delivery,
    colorOptions: options,
    problems,
    matches,
    leftover
  };
}

// Vorschau: liest die Bestaetigung und schlaegt vor, welche Wuensche sie erfuellt. Speichert nichts.
export async function previewOrderImport(content: string): Promise<OrderImportPreview> {
  const order = parseOrderConfirmation(content);
  const manufacturer = await prisma.manufacturer.findFirst({ where: { name: BAMBU_MANUFACTURER_NAME }, select: { id: true } });
  const materialRows = manufacturer ? await prisma.material.findMany({ where: { manufacturerId: manufacturer.id }, select: { id: true, name: true } }) : [];
  const materials = new Map(materialRows.map((row) => [row.name.trim().toLowerCase(), row]));
  const wishes = await openWishes(prisma, materialRows.map((row) => row.id));
  const context: PreviewContext = { materials, wishes, used: new Set() };
  const lines: OrderImportPreviewLine[] = [];
  const ignoredLines: string[] = [];
  for (const parsed of order.lines) {
    const line = previewLine(parsed, context);
    if (line) {
      lines.push(line);
    } else {
      ignoredLines.push(`${parsed.title} x ${parsed.quantity}`);
    }
  }
  const [imported, users] = await Promise.all([
    order.orderNumber ? prisma.wishlistItem.count({ where: { orderRef: order.orderNumber } }) : Promise.resolve(0),
    prisma.user.findMany({ where: { canUseFilament: true }, select: { id: true, username: true }, orderBy: { username: "asc" } })
  ]);
  return {
    orderNumber: order.orderNumber,
    orderedAt: order.orderedAt,
    shippingCents: order.shippingCents,
    discountCents: order.discountCents,
    alreadyImported: imported > 0,
    lines,
    ignoredLines,
    users: users.map((user) => ({ id: user.id, name: user.username }))
  };
}

interface ApplyContext {
  tx: Prisma.TransactionClient;
  actor: Actor;
  input: OrderImportInput;
  orderedAt: Date | null;
}

interface LineOutcome {
  matched: number;
  created: number;
  manufacturerId: string | null;
}

async function applyLine(context: ApplyContext, line: OrderImportInput["lines"][number], wishes: readonly CandidateWish[], used: Set<string>): Promise<LineOutcome> {
  const { tx, actor, input, orderedAt } = context;
  const material = await tx.material.findUnique({ where: { id: line.materialId }, select: { id: true, name: true, manufacturerId: true, manufacturer: { select: { name: true } } } });
  if (!material) {
    throw new AppError("VALIDATION_ERROR", "Ein Material der Bestellung gibt es nicht (mehr).");
  }
  const preset = resolveOrderColor(presetsOf(material.name), line.colorName);
  const colorName = preset?.name ?? line.colorName;
  const allocation = allocateWishes(candidatesFor(wishes, used, material.id, colorName, line.delivery), line.quantity);
  let matchedQuantity = 0;
  let matched = 0;
  for (const id of allocation.matchedIds) {
    const claimed = await tx.wishlistItem.updateMany({
      where: { id, orderRef: null, status: { not: "DONE" }, stockedAt: null },
      data: { inOrder: true, status: "ORDERED", delivery: line.delivery, unitPriceCents: line.unitPriceCents, orderRef: input.orderNumber, orderedAt, updatedByUserId: actor.id, updatedByName: actor.username }
    });
    used.add(id);
    if (claimed.count === 1) {
      matched += 1;
      matchedQuantity += wishes.find((wish) => wish.id === id)?.quantity ?? 0;
    }
  }
  const leftover = line.quantity - matchedQuantity;
  if (leftover <= 0) {
    return { matched, created: 0, manufacturerId: material.manufacturerId };
  }
  const owner = line.forUserId ? await tx.user.findFirst({ where: { id: line.forUserId, canUseFilament: true }, select: { id: true, username: true } }) : { id: actor.id, username: actor.username };
  if (!owner) {
    throw new AppError("VALIDATION_ERROR", "Für diesen Nutzer kann kein Wunsch angelegt werden.");
  }
  await tx.wishlistItem.create({
    data: {
      title: [material.manufacturer?.name, material.name, colorName].filter(Boolean).join(" ").slice(0, MAX_TITLE_CHARS),
      quantity: leftover,
      status: "ORDERED",
      delivery: line.delivery,
      inOrder: true,
      unitPriceCents: line.unitPriceCents,
      manufacturerId: material.manufacturerId,
      materialId: material.id,
      colorName,
      colorHex: preset?.hex ?? null,
      addedByUserId: owner.id,
      addedByName: owner.username,
      orderRef: input.orderNumber,
      orderedAt
    }
  });
  return { matched, created: 1, manufacturerId: material.manufacturerId };
}

// Versand und Rabatt der Bestellung zu den Nebenkosten des Herstellers addieren (Abrechnung der Sammelbestellung)
async function addOrderCosts(tx: Prisma.TransactionClient, manufacturerId: string, input: OrderImportInput, actor: Actor): Promise<void> {
  if (input.shippingCents === 0 && input.discountCents === 0) {
    return;
  }
  const existing = await tx.wishlistOrderCost.findUnique({ where: { manufacturerId }, select: { shippingCents: true, discountCents: true } });
  const shippingCents = Math.min(1_000_000, (existing?.shippingCents ?? 0) + input.shippingCents);
  const discountCents = Math.min(1_000_000, (existing?.discountCents ?? 0) + input.discountCents);
  await tx.wishlistOrderCost.upsert({
    where: { manufacturerId },
    create: { manufacturerId, shippingCents, discountCents, updatedByName: actor.username },
    update: { shippingCents, discountCents, updatedByName: actor.username }
  });
}

// Uebernimmt die Bestellung: ordnet Wuensche zu (Status "bestellt", in der Bestellliste, Lieferform und Preis aus der Bestaetigung) und
// legt fuer den Rest neue Wuensche an. Alles oder nichts.
export async function applyOrderImport(actor: Actor, input: OrderImportInput, auditActor: AuditActor): Promise<OrderImportResult> {
  const orderedAt = input.orderedAt ? new Date(`${input.orderedAt}T12:00:00Z`) : null;
  const result = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.orderNumber}))`;
      if ((await tx.wishlistItem.count({ where: { orderRef: input.orderNumber } })) > 0) {
        throw new AppError("CONFLICT", "Diese Bestellung wurde schon übernommen.");
      }
      const wishes = await openWishes(tx, [...new Set(input.lines.map((line) => line.materialId))]);
      const used = new Set<string>();
      const total: OrderImportResult = { matched: 0, created: 0 };
      let manufacturerId: string | null = null;
      for (const line of input.lines) {
        const outcome = await applyLine({ tx, actor, input, orderedAt }, line, wishes, used);
        total.matched += outcome.matched;
        total.created += outcome.created;
        manufacturerId ??= outcome.manufacturerId;
      }
      if (manufacturerId) {
        await addOrderCosts(tx, manufacturerId, input, actor);
      }
      return total;
    },
    { timeout: 30_000 }
  );
  await recordAudit({
    actor: auditActor,
    action: "EVENT",
    area: "WISHLIST",
    description: `Bestellbestätigung ${input.orderNumber} übernommen (${result.matched} Wünsche zugeordnet, ${result.created} neu angelegt)`
  });
  return result;
}
