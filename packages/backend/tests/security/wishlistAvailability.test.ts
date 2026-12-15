import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { resetShopStateForTests, setShopPageFetcherForTests } from "../../src/services/bambuShopService.js";
import { createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

function offer(name: string, price: string, availability: string): string {
  return `{"name": "${name}", "offers": {"price": ${price}, "availability": "https://schema.org/${availability}"}}`;
}
const MATTE_PAGE = [offer("PLA Matte - Anthrazit (11101) / Nachfüllung / 1 kg", "16.99", "InStock"), offer("PLA Matte - Knochenweiß (11103) / Nachfüllung / 1 kg", "16.99", "OutOfStock")].join(",");

describe("Wunschliste: Lieferbarkeit im Bambu-Shop - Negativ-Tests", () => {
  const app = createApp();
  let user: TestUser;
  let requested: string[] = [];
  let fetcherBehavior: "ok" | "fail" | "challenge" = "ok";

  const call = (method: "get" | "post", url: string, who: TestUser | null, body: object = {}) => {
    const req = request(app)[method](url);
    return (who ? req.set("Cookie", who.cookie) : req).send(body);
  };

  async function bambuWish(materialName: string): Promise<void> {
    const manufacturer = (await prisma.manufacturer.findFirst({ where: { name: "Bambu Lab" } })) ?? (await prisma.manufacturer.create({ data: { name: "Bambu Lab" } }));
    const material = (await prisma.material.findFirst({ where: { name: materialName, manufacturerId: manufacturer.id } })) ?? (await prisma.material.create({ data: { name: materialName, manufacturerId: manufacturer.id, printTempMinC: 190, printTempMaxC: 220, bedTempC: 60 } }));
    await prisma.wishlistItem.create({
      data: { title: `Bambu Lab ${materialName} Anthrazit`, quantity: 1, manufacturerId: manufacturer.id, materialId: material.id, colorName: "Anthrazit", addedByUserId: user.id, addedByName: user.username }
    });
  }

  before(async () => {
    await resetInventoryData();
    await prisma.wishlistItem.deleteMany();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    user = await createLoggedInUser(app, "shopuser");
  });

  beforeEach(async () => {
    resetShopStateForTests();
    requested = [];
    fetcherBehavior = "ok";
    setShopPageFetcherForTests(async (handle) => {
      requested.push(handle);
      if (fetcherBehavior === "fail") {
        throw new Error("Antwort 403");
      }
      return fetcherBehavior === "challenge" ? "<html><title>Just a moment...</title></html>" : MATTE_PAGE;
    }, 0);
    await prisma.wishlistItem.deleteMany();
  });

  after(async () => {
    setShopPageFetcherForTests(null);
    resetShopStateForTests();
    await prisma.wishlistItem.deleteMany();
    await prisma.material.deleteMany();
    await prisma.manufacturer.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("lehnt anonyme Zugriffe ab (401), Lesen und Abfragen", async () => {
    assert.equal((await call("get", "/api/wishlist/availability", null)).status, 401);
    assert.equal((await call("post", "/api/wishlist/availability/refresh", null)).status, 401);
    assert.deepEqual(requested, []);
  });

  it("fragt nur die Seiten ab, die Wuensche brauchen - ohne Wuensche gar keine", async () => {
    const empty = await call("post", "/api/wishlist/availability/refresh", user);
    assert.equal(empty.status, 200);
    assert.deepEqual(requested, []);
    resetShopStateForTests();
    await bambuWish("PLA Matte");
    await bambuWish("Frei Erfunden");
    const res = await call("post", "/api/wishlist/availability/refresh", user);
    assert.equal(res.status, 200);
    assert.deepEqual(requested, ["pla-matte"]);
    assert.equal(res.body.data.started, true);
    assert.equal(res.body.data.state.products["pla-matte"].variants.length, 2);
    const read = await call("get", "/api/wishlist/availability", user);
    assert.equal(read.body.data.products["pla-matte"].variants[0].color, "Anthrazit");
    assert.equal(typeof read.body.data.checkedAt, "string");
  });

  it("lehnt Angaben im Body ab (400): kein Einfluss des Clients auf Adressen", async () => {
    await bambuWish("PLA Matte");
    const res = await call("post", "/api/wishlist/availability/refresh", user, { url: "https://example.com", handle: "../x" });
    assert.equal(res.status, 400);
    assert.deepEqual(requested, []);
  });

  it("fragt den Shop innerhalb einer Minute nicht erneut ab", async () => {
    await bambuWish("PLA Matte");
    assert.equal((await call("post", "/api/wishlist/availability/refresh", user)).body.data.started, true);
    const again = await call("post", "/api/wishlist/availability/refresh", user);
    assert.equal(again.status, 200);
    assert.equal(again.body.data.started, false);
    assert.deepEqual(requested, ["pla-matte"]);
    assert.equal(again.body.data.state.products["pla-matte"].variants.length, 2);
  });

  it("meldet einen Shop-Fehler als 502 und behaelt den alten Stand", async () => {
    await bambuWish("PLA Matte");
    resetShopStateForTests();
    fetcherBehavior = "fail";
    const failed = await call("post", "/api/wishlist/availability/refresh", user);
    assert.equal(failed.status, 502);
    assert.equal(failed.body.error.code, "UPSTREAM_ERROR");
    assert.equal(JSON.stringify(failed.body).includes("403"), false);
    const read = await call("get", "/api/wishlist/availability", user);
    assert.deepEqual(read.body.data, { checkedAt: null, products: {} });
  });

  it("uebernimmt eine Pruefseite (keine Varianten) nie als Stand", async () => {
    await bambuWish("PLA Matte");
    fetcherBehavior = "challenge";
    assert.equal((await call("post", "/api/wishlist/availability/refresh", user)).status, 502);
    assert.deepEqual((await call("get", "/api/wishlist/availability", user)).body.data.products, {});
  });
});

describe("Wunschliste: Lieferbarkeit von Zubehoer - Negativ-Tests", () => {
  const app = createApp();
  let user: TestUser;
  let requested: string[] = [];

  const accessory = (shopUrl: string | null, status: "OPEN" | "DONE" = "OPEN") =>
    prisma.wishlistItem.create({ data: { title: "Zubehoer", kind: "ACCESSORY", shopUrl, status, addedByUserId: user.id, addedByName: user.username } });

  before(async () => {
    await resetInventoryData();
    await prisma.wishlistItem.deleteMany();
    user = await createLoggedInUser(app, "accessoryshopuser");
  });

  beforeEach(async () => {
    resetShopStateForTests();
    requested = [];
    setShopPageFetcherForTests(async (handle) => {
      requested.push(handle);
      return MATTE_PAGE;
    }, 0);
    await prisma.wishlistItem.deleteMany();
  });

  after(async () => {
    setShopPageFetcherForTests(null);
    resetShopStateForTests();
    await prisma.wishlistItem.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  const refresh = () => request(app).post("/api/wishlist/availability/refresh").set("Cookie", user.cookie).send({});

  it("fragt die Produktseite eines Zubehoer-Links ab und liefert den Stand", async () => {
    await accessory("https://eu.store.bambulab.com/de/products/silicone-tube?id=7");
    const res = await refresh();
    assert.equal(res.status, 200);
    assert.deepEqual(requested, ["silicone-tube"]);
    assert.equal(res.body.data.state.products["silicone-tube"].variants.length, 2);
  });

  it("ruft nie fremde Adressen, erledigte Wuensche oder Wuensche ohne Link ab", async () => {
    await accessory("https://example.com/de/products/boese-seite");
    await accessory("https://eu.store.bambulab.com.example.com/de/products/boese-seite");
    await accessory("https://eu.store.bambulab.com/de/products/erledigt", "DONE");
    await accessory(null);
    assert.equal((await refresh()).status, 200);
    assert.deepEqual(requested, []);
  });

  it("fragt eine Seite nur einmal ab, auch wenn mehrere Wuensche auf sie zeigen, und begrenzt die Anzahl der Seiten", async () => {
    await accessory("https://eu.store.bambulab.com/de/products/silicone-tube?id=1");
    await accessory("https://eu.store.bambulab.com/de/products/silicone-tube?id=2");
    assert.equal((await refresh()).status, 200);
    assert.deepEqual(requested, ["silicone-tube"]);

    resetShopStateForTests();
    requested = [];
    await prisma.wishlistItem.deleteMany();
    for (let i = 0; i < 80; i += 1) {
      await accessory(`https://eu.store.bambulab.com/de/products/teil-${String(i).padStart(3, "0")}`);
    }
    assert.equal((await refresh()).status, 200);
    assert.equal(requested.length, 60);
  });
});
