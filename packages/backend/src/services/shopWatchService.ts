import {
  bambuShopHandle,
  bambuShopVariantUrl,
  handlesToCheck,
  planRestock,
  relevantShopVariants,
  type WatchableWish
} from "@filapilot/shared";
import { logger } from "../logger.js";
import { prisma } from "../prisma.js";
import { recordAudit, SYSTEM_ACTOR } from "./auditService.js";
import { sendRestockEmail } from "./mailService.js";
import { getShopFailures, getShopState, MAX_PAGES_PER_REFRESH, refreshShopPages } from "./bambuShopService.js";

// Threat-Model: Kein Nutzer loest etwas aus - der Zeitplan laeuft ohne Route. Mails gehen nur an den Besitzer des Wunsches
// (addedByUserId) und nur, wenn er sie nicht abgeschaltet hat; die Adresse kommt aus der Datenbank, nie aus Shop-Daten.
// Aus dem Shop kommen nur Zahlen und Verfuegbarkeit, die Mail nennt Titel des Wunsches und eine Adresse des Bambu-Shops.
// Ein Wunsch wird vor dem Versand "beansprucht" (restockWatch false, nur wenn er noch true ist): so verschickt auch bei
// gleichzeitigen Laeufen nur einer die Mail; scheitert der Versand, wird die Beobachtung zurueckgegeben.

export interface RestockMail {
  toEmail: string;
  username: string;
  title: string;
  // Seite im Shop (Variante, wenn bekannt); null, wenn es keine gibt
  shopUrl: string | null;
  priceCents: number | null;
}

export type RestockMailer = (mail: RestockMail) => Promise<boolean>;

let mailer: RestockMailer = sendRestockEmail;

// Nur fuer Tests: ersetzt den Versand; null = zurueck zum Normalzustand.
export function setRestockMailerForTests(replacement: RestockMailer | null): void {
  mailer = replacement ?? sendRestockEmail;
}

const MAX_WISHES = 1000;

interface LoadedWish extends WatchableWish {
  title: string;
  addedByUserId: string | null;
}

async function loadOpenWishes(): Promise<LoadedWish[]> {
  const rows = await prisma.wishlistItem.findMany({
    where: { status: "OPEN" },
    select: {
      id: true,
      title: true,
      kind: true,
      shopUrl: true,
      delivery: true,
      colorName: true,
      restockWatch: true,
      addedByUserId: true,
      manufacturer: { select: { name: true } },
      material: { select: { name: true } }
    },
    orderBy: { createdAt: "asc" },
    take: MAX_WISHES
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    kind: row.kind,
    shopUrl: row.shopUrl,
    delivery: row.delivery,
    colorName: row.colorName,
    restockWatch: row.restockWatch,
    addedByUserId: row.addedByUserId,
    manufacturerName: row.manufacturer?.name ?? null,
    materialName: row.material?.name ?? null
  }));
}

async function mailOf(wish: LoadedWish, shopUrlOfVariant: string | null, priceCents: number | null): Promise<RestockMail | null> {
  if (!wish.addedByUserId) {
    return null;
  }
  const owner = await prisma.user.findUnique({
    where: { id: wish.addedByUserId },
    select: { username: true, email: true, notifyWishlistRestock: true }
  });
  if (!owner?.notifyWishlistRestock) {
    return null;
  }
  return { toEmail: owner.email, username: owner.username, title: wish.title, shopUrl: shopUrlOfVariant, priceCents };
}

// Beansprucht einen beobachteten Wunsch; nur wer ihn bekommt (genau eine Auswertung), darf die Mail schicken.
async function claim(id: string): Promise<boolean> {
  const result = await prisma.wishlistItem.updateMany({ where: { id, restockWatch: true, status: "OPEN" }, data: { restockWatch: false } });
  return result.count === 1;
}

async function notifyOwner(wish: LoadedWish, mail: RestockMail | null): Promise<void> {
  if (!(await claim(wish.id))) {
    return;
  }
  if (!mail) {
    // Keine Mail erwuenscht oder kein Besitzer mehr: die Beobachtung ist damit erledigt
    return;
  }
  let sent = false;
  try {
    sent = await mailer(mail);
  } catch (err) {
    logger.error("Mail zur Wiederverfuegbarkeit konnte nicht gesendet werden", { wishId: wish.id, err });
  }
  if (!sent) {
    await prisma.wishlistItem.updateMany({ where: { id: wish.id }, data: { restockWatch: true } });
    return;
  }
  await recordAudit({
    actor: SYSTEM_ACTOR,
    action: "EVENT",
    area: "WISHLIST",
    entityId: wish.id,
    description: `${wish.title}: wieder lieferbar, E-Mail an ${mail.username}`
  });
}

// Vergleicht den gelesenen Shop-Stand mit den offenen Wuenschen: merkt sich ausverkaufte und benachrichtigt bei lieferbaren.
export async function evaluateRestocks(): Promise<void> {
  const wishes = await loadOpenWishes();
  const state = getShopState();
  const plan = planRestock(wishes, state);
  if (plan.startWatching.length > 0) {
    await prisma.wishlistItem.updateMany({ where: { id: { in: plan.startWatching }, status: "OPEN" }, data: { restockWatch: true } });
  }
  for (const id of plan.notify) {
    const wish = wishes.find((candidate) => candidate.id === id);
    if (!wish) {
      continue;
    }
    const variant = relevantShopVariants(wish, state).find((candidate) => candidate.available);
    const link = wish.kind === "ACCESSORY" ? wish.shopUrl : variantLink(wish, variant?.id ?? null);
    await notifyOwner(wish, await mailOf(wish, link ?? null, variant?.priceCents ?? null));
  }
}

// Adresse der Variante im Shop; null, wenn der Wunsch keine Produktseite hat
function variantLink(wish: LoadedWish, variantId: string | null): string | null {
  const handle = bambuShopHandle(wish.manufacturerName, wish.materialName);
  return handle ? bambuShopVariantUrl(handle, variantId) : null;
}

// Ein Durchlauf des Zeitplans: die faelligen Seiten lesen, dann auswerten. Fehler werden geloggt und beenden nie den Prozess.
export async function runShopWatchTick(now = Date.now()): Promise<void> {
  try {
    const wishes = await loadOpenWishes();
    const handles = handlesToCheck(wishes, getShopState(), getShopFailures(), now).slice(0, MAX_PAGES_PER_REFRESH);
    if (handles.length > 0) {
      await refreshShopPages(handles, now);
    }
    await evaluateRestocks();
  } catch (err) {
    logger.warn("Automatische Pruefung des Bambu-Shops fehlgeschlagen - naechster Versuch beim naechsten Durchlauf", { err });
  }
}
