import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import {
  getRefreshStatus,
  refreshCatalogIfDue,
  resetCatalogAttemptForTests,
  startCatalogRefresh,
  syncCatalog
} from "../../src/services/sizzleCatalogService.js";
import { retryAfterMs } from "../../src/services/sizzleShopPause.js";

// Der Shop (Shopify) antwortet Programmen ohne Signatur mit 429. Nie gegen den echten Shop: fetch ist ersetzt.
describe("SizzleBrothers-Shop bremst (429)", () => {
  let calls = 0;

  beforeEach(() => {
    calls = 0;
    resetCatalogAttemptForTests();
    mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-12T12:00:00Z") });
    mock.method(globalThis, "fetch", () => {
      calls += 1;
      return Promise.resolve(new Response("{}", { status: 429, headers: { "retry-after": "60" } }));
    });
  });

  afterEach(() => {
    mock.restoreAll();
    mock.timers.reset();
    resetCatalogAttemptForTests();
  });

  it("meldet verstaendlich, dass der Shop bremst und die bisherigen Preise bleiben", async () => {
    await assert.rejects(syncCatalog());
    const status = getRefreshStatus();
    assert.equal(status.state, "error");
    assert.match(status.message ?? "", /bremst/);
    assert.match(status.message ?? "", /bisherigen Preise/);
  });

  it("der Knopf fragt erst nach der vom Shop genannten Wartezeit wieder", async () => {
    await assert.rejects(syncCatalog());

    mock.timers.tick(30_000);
    const early = await startCatalogRefresh(0);
    assert.equal(early.started, false);
    assert.equal(early.status.state, "error", "der Grund bleibt sichtbar");
    assert.equal(calls, 1);

    mock.timers.tick(31_000);
    assert.equal((await startCatalogRefresh(0)).started, true);
    await assert.rejects(syncCatalog());
    assert.equal(calls, 2);
  });

  it("automatische Abrufe pausieren eine Stunde", async () => {
    await assert.rejects(syncCatalog());

    mock.timers.tick(59 * 60_000);
    assert.equal((await startCatalogRefresh(60_000)).started, false);
    assert.equal(await refreshCatalogIfDue(60_000), false);
    assert.equal(calls, 1);
  });

  it("liest Retry-After in Sekunden, mindestens eine Minute, hoechstens einen Tag", () => {
    assert.equal(retryAfterMs("120"), 120_000);
    assert.equal(retryAfterMs("1"), 60_000);
    assert.equal(retryAfterMs(null), 60_000);
    assert.equal(retryAfterMs("bald"), 60_000);
    assert.equal(retryAfterMs("999999999"), 24 * 60 * 60_000);
  });
});
