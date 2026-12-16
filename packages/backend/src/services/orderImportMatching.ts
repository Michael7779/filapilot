import type { Prisma } from "@prisma/client";
import { BAMBU_MANUFACTURER_NAME, getColorPresets, shopColorKey, type OrderImportColorOption, type WishlistChosenDelivery } from "@filapilot/shared";
import { prisma } from "../prisma.js";

// Zuordnung der Positionen einer Bestellbestaetigung: Farbe der Stammdaten finden und passende offene Wuensche bestimmen.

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

export function presetsOf(materialName: string): OrderImportColorOption[] {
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
export type CandidateWish = Prisma.WishlistItemGetPayload<{ select: typeof WISH_SELECT }>;

export async function openWishes(db: Prisma.TransactionClient | typeof prisma, materialIds: readonly string[]): Promise<CandidateWish[]> {
  return db.wishlistItem.findMany({
    where: { materialId: { in: [...materialIds] }, status: { not: "DONE" }, stockedAt: null, orderRef: null },
    select: WISH_SELECT
  });
}

// Wuensche, die eine Position erfuellen koennen: gleiches Material, gleiche Farbe, passende Lieferform ("egal" passt zu jeder)
export function candidatesFor(wishes: readonly CandidateWish[], used: ReadonlySet<string>, materialId: string, colorName: string, delivery: WishlistChosenDelivery): CandidateWish[] {
  const key = shopColorKey(colorName);
  return wishes.filter(
    (wish) => !used.has(wish.id) && wish.materialId === materialId && wish.colorName !== null && shopColorKey(wish.colorName) === key && (wish.delivery === "ANY" || wish.delivery === delivery)
  );
}
