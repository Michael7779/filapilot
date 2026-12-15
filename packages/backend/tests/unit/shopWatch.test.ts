import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DAILY_CHECK_MS,
  DUE_CHECK_MS,
  DUE_FRESH_WINDOW_MS,
  DUE_SLOW_CHECK_MS,
  DUE_URGENT_CHECK_MS,
  DUE_URGENT_WINDOW_MS,
  FAILURE_BACKOFF_MS,
  THROTTLE_BACKOFF_MS,
  handlesToCheck,
  planRestock,
  shopHandleOfWish,
  type BambuShopState,
  type ShopVariant,
  type WatchableWish
} from "@filapilot/shared";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const HOUR = 3_600_000;
const iso = (ms: number): string => new Date(ms).toISOString();

const variant = (over: Partial<ShopVariant>): ShopVariant => ({ color: "Schwarz", delivery: "SPOOL", priceCents: 1999, available: true, id: "1", restockAt: null, ...over });
const stateOf = (checkedAgoMs: number, variants: ShopVariant[], handle = "tpu-for-ams"): BambuShopState => ({
  checkedAt: iso(NOW - checkedAgoMs),
  products: { [handle]: { checkedAt: iso(NOW - checkedAgoMs), variants } }
});

const tpu = (over: Partial<WatchableWish> = {}): WatchableWish => ({
  id: "w1",
  restockWatch: false,
  manufacturerName: "Bambu Lab",
  materialName: "TPU for AMS",
  colorName: "Schwarz",
  delivery: "SPOOL",
  kind: "FILAMENT",
  shopUrl: null,
  ...over
});

describe("Shop-Beobachtung: welche Produktseite gehoert zu einem Wunsch", () => {
  it("Filament ueber Hersteller und Material, Zubehoer ueber den Link, sonst keine", () => {
    assert.equal(shopHandleOfWish(tpu()), "tpu-for-ams");
    assert.equal(shopHandleOfWish(tpu({ kind: "ACCESSORY", materialName: null, colorName: null, delivery: "ANY", shopUrl: "https://eu.store.bambulab.com/de/products/silicone-tube?id=1" })), "silicone-tube");
    assert.equal(shopHandleOfWish(tpu({ manufacturerName: "Anderer" })), null);
    assert.equal(shopHandleOfWish(tpu({ kind: "ACCESSORY", shopUrl: "https://example.com/de/products/x" })), null);
  });
});

describe("Shop-Beobachtung: welche Seiten jetzt abgefragt werden", () => {
  const sold = (restockAt: string | null): ShopVariant[] => [variant({ available: false, restockAt })];

  it("fragt eine noch nie gelesene Seite ab, eine frische nicht", () => {
    assert.deepEqual(handlesToCheck([tpu()], null, {}, NOW), ["tpu-for-ams"]);
    assert.deepEqual(handlesToCheck([tpu()], stateOf(HOUR, sold(null)), {}, NOW), []);
  });

  it("fragt jede Seite mindestens einmal am Tag ab", () => {
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DAILY_CHECK_MS + HOUR, sold(null)), {}, NOW), ["tpu-for-ams"]);
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DAILY_CHECK_MS - HOUR, sold(null)), {}, NOW), []);
  });

  it("fragt in den ersten Stunden nach dem genannten Termin alle 15 Minuten ab, vorher nicht", () => {
    const future = sold(iso(NOW + 2 * HOUR));
    const past = sold(iso(NOW - HOUR));
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_URGENT_CHECK_MS + 1, future), {}, NOW), []);
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_URGENT_CHECK_MS + 1, past), {}, NOW), ["tpu-for-ams"]);
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_URGENT_CHECK_MS - 60_000, past), {}, NOW), []);
  });

  it("liest bei einem 15-Minuten-Zeitplan nicht einen Durchlauf zu spaet, auch wenn der Zeitgeber ein paar Sekunden frueh ausloest", () => {
    const past = sold(iso(NOW - HOUR));
    assert.deepEqual(handlesToCheck([tpu()], stateOf(15 * 60_000 - 5_000, past), {}, NOW), ["tpu-for-ams"]);
    const day = sold(iso(NOW - 24 * HOUR));
    assert.deepEqual(handlesToCheck([tpu()], stateOf(HOUR - 5_000, day), {}, NOW), ["tpu-for-ams"]);
    assert.ok(DAILY_CHECK_MS < 24 * HOUR, "die Tagespruefung muss unter 24 Stunden liegen");
  });

  it("liest nach den ersten Stunden bis zum dritten Tag stuendlich, nicht alle 15 Minuten", () => {
    const later = sold(iso(NOW - DUE_URGENT_WINDOW_MS - HOUR));
    assert.deepEqual(handlesToCheck([tpu()], stateOf(20 * 60_000, later), {}, NOW), []);
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_CHECK_MS + 1, later), {}, NOW), ["tpu-for-ams"]);
  });

  it("liest nach drei Tagen ohne Nachschub nur noch alle sechs Stunden, bis zwei Wochen nach dem Termin", () => {
    const slipped = sold(iso(NOW - DUE_FRESH_WINDOW_MS - HOUR));
    assert.deepEqual(handlesToCheck([tpu()], stateOf(2 * HOUR, slipped), {}, NOW), []);
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_SLOW_CHECK_MS + 1, slipped), {}, NOW), ["tpu-for-ams"]);
    const fresh = sold(iso(NOW - DUE_FRESH_WINDOW_MS + HOUR));
    assert.deepEqual(handlesToCheck([tpu()], stateOf(2 * HOUR, fresh), {}, NOW), ["tpu-for-ams"]);
    assert.deepEqual(handlesToCheck([tpu()], stateOf(20 * 60_000, fresh), {}, NOW), []);
  });

  it("beachtet nur Varianten, die zum Wunsch passen, und nur Termine der letzten zwei Wochen", () => {
    const otherColor = [variant({ color: "Rot", available: false, restockAt: iso(NOW - HOUR) })];
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_CHECK_MS + HOUR, otherColor), {}, NOW), []);
    const stale = sold(iso(NOW - 15 * 24 * HOUR));
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_CHECK_MS + HOUR, stale), {}, NOW), []);
    const available = [variant({ available: true, restockAt: iso(NOW - HOUR) })];
    assert.deepEqual(handlesToCheck([tpu()], stateOf(DUE_CHECK_MS + HOUR, available), {}, NOW), []);
  });

  it("versucht es nach einem normalen Fehler beim uebernaechsten 15-Minuten-Durchlauf wieder, nicht sofort", () => {
    const failure = (ago: number) => ({ "tpu-for-ams": { at: NOW - ago, throttled: false } });
    assert.deepEqual(handlesToCheck([tpu()], null, failure(15 * 60_000), NOW), []);
    assert.deepEqual(handlesToCheck([tpu()], null, failure(30 * 60_000 - 5_000), NOW), ["tpu-for-ams"]);
    assert.ok(FAILURE_BACKOFF_MS < 30 * 60_000);
  });

  it("wartet laenger, wenn der Shop ausdruecklich bremst", () => {
    const throttled = (ago: number) => ({ "tpu-for-ams": { at: NOW - ago, throttled: true } });
    assert.deepEqual(handlesToCheck([tpu()], null, throttled(2 * HOUR), NOW), []);
    assert.deepEqual(handlesToCheck([tpu()], null, throttled(THROTTLE_BACKOFF_MS + 1), NOW), ["tpu-for-ams"]);
  });

  it("nennt jede Seite nur einmal und ignoriert Wuensche ohne Shop-Seite", () => {
    assert.deepEqual(handlesToCheck([tpu({ id: "a" }), tpu({ id: "b", colorName: "Rot" }), tpu({ id: "c", manufacturerName: "Anderer" })], null, {}, NOW), ["tpu-for-ams"]);
  });
});

describe("Shop-Beobachtung: wer wird benachrichtigt", () => {
  const state = (available: boolean): BambuShopState => stateOf(HOUR, [variant({ available })]);

  it("merkt sich ausverkaufte Wuensche und benachrichtigt erst, wenn ein beobachteter lieferbar wird", () => {
    assert.deepEqual(planRestock([tpu()], state(false)), { startWatching: ["w1"], notify: [] });
    assert.deepEqual(planRestock([tpu({ restockWatch: true })], state(false)), { startWatching: [], notify: [] });
    assert.deepEqual(planRestock([tpu({ restockWatch: true })], state(true)), { startWatching: [], notify: ["w1"] });
  });

  it("benachrichtigt nie fuer etwas, das nie ausverkauft war oder nicht im Shop gefunden wird", () => {
    assert.deepEqual(planRestock([tpu()], state(true)), { startWatching: [], notify: [] });
    assert.deepEqual(planRestock([tpu({ restockWatch: true, colorName: "Rot" })], state(true)), { startWatching: [], notify: [] });
    assert.deepEqual(planRestock([tpu({ restockWatch: true })], null), { startWatching: [], notify: [] });
  });
});
