import { z } from "zod";

// Liest die Antwort des Shops (products.json). Die Antwort ist fremde Daten, siehe Threat-Model in sizzleCatalogService.ts.

const shopImageSchema = z.object({ src: z.string() });
const shopVariantSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  price: z.string(),
  available: z.boolean().optional().default(true),
  featured_image: shopImageSchema.nullable().optional()
});
const shopProductSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  handle: z.string().regex(/^[a-z0-9-]+$/i).max(200),
  product_type: z.string().optional().default(""),
  variants: z.array(shopVariantSchema).min(1),
  images: z.array(shopImageSchema).optional().default([])
});

export interface ParsedVariant {
  shopifyVariantId: string;
  shopifyProductId: string;
  handle: string;
  title: string;
  variantTitle: string | null;
  productType: string | null;
  imageUrl: string | null;
  priceCents: number;
  available: boolean;
}

// "14.70" -> 1470; nur Euro mit hoechstens zwei Nachkommastellen, nie ueber Gleitkomma gerechnet.
export function priceToCents(text: string): number | null {
  const [whole = "", fraction, ...rest] = text.trim().split(".");
  if (rest.length > 0 || !/^\d{1,6}$/.test(whole) || (fraction !== undefined && !/^\d{1,2}$/.test(fraction))) {
    return null;
  }
  return Number(whole) * 100 + Number((fraction ?? "").padEnd(2, "0"));
}

function httpsImage(src: string | undefined): string | null {
  if (!src) {
    return null;
  }
  try {
    return new URL(src).protocol === "https:" ? src : null;
  } catch {
    return null;
  }
}

// Liest die Antwort des Shops (products.json) in eine Zeile je Variante. Ungueltige Produkte/Varianten werden gezaehlt und
// uebersprungen; ist die Antwort als Ganzes unbrauchbar (kein products-Feld), wird geworfen.
export function parseShopifyProducts(json: unknown): { variants: ParsedVariant[]; skipped: number } {
  const container = z.object({ products: z.array(z.unknown()) }).parse(json);
  const variants: ParsedVariant[] = [];
  let skipped = 0;
  for (const raw of container.products) {
    const parsed = shopProductSchema.safeParse(raw);
    if (!parsed.success) {
      skipped += 1;
      continue;
    }
    const product = parsed.data;
    for (const variant of product.variants) {
      const priceCents = priceToCents(variant.price);
      if (priceCents === null) {
        skipped += 1;
        continue;
      }
      variants.push({
        shopifyVariantId: String(variant.id),
        shopifyProductId: String(product.id),
        handle: product.handle,
        title: product.title,
        variantTitle: variant.title.trim() === "" || variant.title === "Default Title" ? null : variant.title.trim(),
        productType: product.product_type.trim() === "" ? null : product.product_type.trim(),
        imageUrl: httpsImage(variant.featured_image?.src) ?? httpsImage(product.images[0]?.src),
        priceCents,
        available: variant.available
      });
    }
  }
  return { variants, skipped };
}
