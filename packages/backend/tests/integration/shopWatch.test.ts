import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/prisma.js";
import { ShopHttpError, resetShopStateForTests, setShopPageFetcherForTests } from "../../src/services/bambuShopService.js";
import { evaluateRestocks, runShopWatchTick, setRestockMailerForTests, type RestockMail } from "../../src/services/shopWatchService.js";
import { resetInventoryData } from "../helpers/fixtures.js";

const T0 = Date.parse("2026-12-15T12:00:00Z");
const HOUR = 3_600_000;

// Eine verkleinerte Produktseite im Aufbau des Shops: Angebot mit Preis und Verfuegbarkeit, dazu der Termin der Wiederverfuegbarkeit
function matteOffer(inStock: boolean, etaMs: number): string {
  const availability = inStock ? "InStock" : "OutOfStock";
  const eta = inStock ? "" : `{"id":"1110001","isSoldOut":true,"eta":"${etaMs}"}`;
  return `{"name": "PLA Matte - Anthrazit (11101) / Nachfüllung / 1 kg", "offers": {"url": "https://eu.store.bambulab.com/products/pla-matte?id=1110001", "price": 16.99, "availability": "https://schema.org/${availability}"}} ${eta}`;
}
const TUBE_PAGE = `{"name": "Silicone Tubes - 8x12mm RC004", "offers": {"url": "https://eu.store.bambulab.com/products/silicone-tube?id=2220002", "price": 6.21, "availability": "https://schema.org/InStock"}}`;

describe("Shop-Beobachtung: automatische Pruefung und E-Mail - Negativ- und Ablauftests", () => {
  let alice: { id: string };
  let bob: { id: string };
  let manufacturerId: string;
  let materialId: string;
  let mails: RestockMail[] = [];
  let mailResult = true;
  let mattePage = "";
  let fetched: string[] = [];
  let failing: false | "net" | "throttle" = false;

  async function user(name: string, notify = true): Promise<{ id: string }> {
    return prisma.user.create({ data: { username: name, email: `${name}@example.test`, passwordHash: "x", notifyWishlistRestock: notify }, select: { id: true } });
  }

  async function wish(owner: { id: string } | null, over: Record<string, unknown> = {}): Promise<string> {
    const created = await prisma.wishlistItem.create({
      data: {
        title: "Bambu Lab PLA Matte Anthrazit",
        manufacturerId,
        materialId,
        colorName: "Anthrazit",
        delivery: "REFILL",
        addedByUserId: owner?.id ?? null,
        addedByName: "wunscher",
        ...over
      }
    });
    return created.id;
  }

  before(async () => {
    await resetInventoryData();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    manufacturerId = (await prisma.manufacturer.create({ data: { name: "Bambu Lab" } })).id;
    materialId = (await prisma.material.create({ data: { name: "PLA Matte", manufacturerId, printTempMinC: 190, printTempMaxC: 220, bedTempC: 60 } })).id;
  });

  beforeEach(async () => {
    await prisma.wishlistItem.deleteMany();
    await prisma.auditLog.deleteMany();
    await prisma.user.deleteMany();
    alice = await user("watchalice");
    bob = await user("watchbob");
    resetShopStateForTests();
    mails = [];
    mailResult = true;
    fetched = [];
    failing = false;
    mattePage = matteOffer(false, T0 + 2 * HOUR);
    setRestockMailerForTests(async (mail) => {
      mails.push(mail);
      return mailResult;
    });
    setShopPageFetcherForTests(async (handle) => {
      fetched.push(handle);
      if (failing === "throttle") {
        throw new ShopHttpError(429);
      }
      if (failing) {
        throw new Error("Zeitueberschreitung");
      }
      return handle === "silicone-tube" ? TUBE_PAGE : mattePage;
    }, 0);
  });

  after(async () => {
    setRestockMailerForTests(null);
    setShopPageFetcherForTests(null);
    resetShopStateForTests();
    await prisma.wishlistItem.deleteMany();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const watching = async (id: string): Promise<boolean | undefined> => (await prisma.wishlistItem.findUnique({ where: { id } }))?.restockWatch;

  it("prueft nach dem genannten Termin erneut und schreibt dem Besitzer des Wunsches genau eine Mail", async () => {
    const id = await wish(alice);
    await runShopWatchTick(T0);
    assert.deepEqual(fetched, ["pla-matte"]);
    assert.equal(await watching(id), true);
    assert.equal(mails.length, 0);

    mattePage = matteOffer(true, 0);
    await runShopWatchTick(T0 + HOUR);
    assert.equal(fetched.length, 1, "vor dem Termin keine neue Abfrage");
    assert.equal(mails.length, 0);

    await runShopWatchTick(T0 + 2 * HOUR + 60_000);
    assert.equal(fetched.length, 2, "kurz nach dem Termin wird neu gelesen");
    assert.equal(mails.length, 1);
    assert.equal(mails[0]?.toEmail, "watchalice@example.test");
    assert.match(mails[0]?.title ?? "", /PLA Matte/);
    assert.equal(mails[0]?.shopUrl, "https://eu.store.bambulab.com/de/products/pla-matte?id=1110001");
    assert.equal(await watching(id), false);

    await runShopWatchTick(T0 + 40 * HOUR);
    await evaluateRestocks();
    assert.equal(mails.length, 1, "keine zweite Mail fuer dasselbe Ereignis");
    const audit = await prisma.auditLog.findMany({ where: { area: "WISHLIST" } });
    assert.ok(audit.some((entry) => entry.username === "System" && entry.description.includes("watchalice")));
  });

  it("schreibt nicht fuer Wuensche, die nie ausverkauft waren", async () => {
    const id = await wish(alice);
    mattePage = matteOffer(true, 0);
    await runShopWatchTick(T0);
    await runShopWatchTick(T0 + 30 * HOUR);
    assert.equal(mails.length, 0);
    assert.equal(await watching(id), false);
  });

  it("schreibt dem Besitzer des Wunsches, nicht dem, der gerade prueft - und nur bei offenen Wuenschen", async () => {
    const mine = await wish(alice);
    const ordered = await wish(bob, { status: "ORDERED" });
    const done = await wish(bob, { status: "DONE" });
    await runShopWatchTick(T0);
    assert.equal(await watching(mine), true);
    assert.equal(await watching(ordered), false);
    assert.equal(await watching(done), false);
    mattePage = matteOffer(true, 0);
    await runShopWatchTick(T0 + 7 * HOUR);
    assert.deepEqual(mails.map((mail) => mail.toEmail), ["watchalice@example.test"]);
  });

  it("respektiert, wenn der Besitzer keine Mails will, und raeumt die Beobachtung trotzdem weg", async () => {
    const quiet = await user("watchquiet", false);
    const id = await wish(quiet);
    await runShopWatchTick(T0);
    mattePage = matteOffer(true, 0);
    await runShopWatchTick(T0 + 7 * HOUR);
    assert.equal(mails.length, 0);
    assert.equal(await watching(id), false);
  });

  it("schreibt nicht, wenn der Besitzer des Wunsches nicht mehr existiert", async () => {
    const id = await wish(null);
    await runShopWatchTick(T0);
    mattePage = matteOffer(true, 0);
    await runShopWatchTick(T0 + 7 * HOUR);
    assert.equal(mails.length, 0);
    assert.equal(await watching(id), false);
  });

  it("behaelt die Beobachtung, wenn der Versand scheitert, und versucht es spaeter erneut", async () => {
    const id = await wish(alice);
    await runShopWatchTick(T0);
    mattePage = matteOffer(true, 0);
    mailResult = false;
    await runShopWatchTick(T0 + 7 * HOUR);
    assert.equal(mails.length, 1);
    assert.equal(await watching(id), true);
    mailResult = true;
    await evaluateRestocks();
    assert.equal(mails.length, 2);
    assert.equal(await watching(id), false);
  });

  it("schickt bei gleichzeitigen Auswertungen nur eine Mail", async () => {
    await wish(alice);
    await runShopWatchTick(T0);
    mattePage = matteOffer(true, 0);
    await runShopWatchTick(T0 + 7 * HOUR);
    // Zustand zuruecksetzen: wieder beobachten, Shop sagt lieferbar
    await prisma.wishlistItem.updateMany({ data: { restockWatch: true } });
    mails = [];
    await Promise.all([evaluateRestocks(), evaluateRestocks(), evaluateRestocks()]);
    assert.equal(mails.length, 1);
  });

  it("versucht es nach einem normalen Fehler nach etwa einer halben Stunde erneut, aber nicht schon nach Minuten", async () => {
    await wish(alice);
    failing = "net";
    await runShopWatchTick(T0);
    assert.equal(fetched.length, 1);
    await runShopWatchTick(T0 + 15 * 60_000);
    assert.equal(fetched.length, 1, "kurz danach kein neuer Versuch");
    failing = false;
    await runShopWatchTick(T0 + 30 * 60_000);
    assert.equal(fetched.length, 2, "beim uebernaechsten Durchlauf wieder");
  });

  it("liest in den ersten Stunden nach dem Termin alle 15 Minuten und meldet das Nachschub-Ende sofort", async () => {
    const id = await wish(alice);
    await runShopWatchTick(T0);
    assert.equal(await watching(id), true);
    const afterDate = T0 + 2 * HOUR + 60_000;
    await runShopWatchTick(afterDate);
    assert.equal(fetched.length, 2, "nach dem Termin neu gelesen, weiter ausverkauft");
    await runShopWatchTick(afterDate + 15 * 60_000);
    assert.equal(fetched.length, 3, "15 Minuten spaeter wieder");
    mattePage = matteOffer(true, 0);
    await runShopWatchTick(afterDate + 30 * 60_000);
    assert.equal(fetched.length, 4);
    assert.equal(mails.length, 1);
  });

  it("wartet laenger, wenn der Shop ausdruecklich bremst (429)", async () => {
    await wish(alice);
    failing = "throttle";
    await runShopWatchTick(T0);
    assert.equal(fetched.length, 1);
    failing = false;
    await runShopWatchTick(T0 + HOUR);
    await runShopWatchTick(T0 + 2 * HOUR);
    assert.equal(fetched.length, 1, "innerhalb von drei Stunden kein neuer Versuch");
    await runShopWatchTick(T0 + 3 * HOUR + 60_000);
    assert.equal(fetched.length, 2);
  });

  it("fragt ohne offene Wuensche den Shop gar nicht", async () => {
    await runShopWatchTick(T0);
    assert.deepEqual(fetched, []);
  });

  it("beobachtet auch Zubehoer ueber den Link und nennt Link und Preis in der Mail", async () => {
    const link = "https://eu.store.bambulab.com/de/products/silicone-tube?id=2220002";
    const id = await prisma.wishlistItem.create({ data: { title: "Silikonschlauch", kind: "ACCESSORY", shopUrl: link, addedByUserId: alice.id, addedByName: "a" } }).then((row) => row.id);
    // Der Stand "ausverkauft" wird vorgegeben: der Shop liefert danach "lieferbar"
    await prisma.wishlistItem.update({ where: { id }, data: { restockWatch: true } });
    await runShopWatchTick(T0);
    assert.equal(mails.length, 1);
    assert.equal(mails[0]?.shopUrl, link);
    assert.equal(mails[0]?.priceCents, 621);
  });
});
