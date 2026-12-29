import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { apiPath, setGroupConnection, setRemoteConnection } from "../../src/lib/apiPath.js";

afterEach(() => {
  setRemoteConnection(null);
  setGroupConnection(null);
});

describe("apiPath", () => {
  it("leitet ohne gewaehlte Verbindung nichts um", () => {
    assert.equal(apiPath("/spools?inventoryId=1", "/spools"), "/spools?inventoryId=1");
  });

  it("leitet bei einem fremden Lager nur die Anfragen der Lager-Seiten um", () => {
    setRemoteConnection("c1");
    assert.equal(apiPath("/spools?inventoryId=1", "/spools"), "/remote/c1/spools?inventoryId=1");
    assert.equal(apiPath("/printers/p/camera/frame", "/printers"), "/remote/c1/printers/p/camera/frame");
    assert.equal(apiPath("/materials", "/"), "/remote/c1/materials");
    // Einstellungen und Wunschliste bleiben immer beim eigenen Server
    assert.equal(apiPath("/spools", "/settings/lager"), "/spools");
    assert.equal(apiPath("/wishlist", "/spools"), "/wishlist");
    assert.equal(apiPath("/inventories", "/spools"), "/inventories");
    assert.equal(apiPath("/transfers", "/spools"), "/transfers");
    assert.equal(apiPath("/spoolman/import", "/spools"), "/spoolman/import");
  });

  it("leitet bei der Sammelbestellung nur Wunschlisten-Anfragen auf deren Seiten um", () => {
    setGroupConnection("c2");
    assert.equal(apiPath("/wishlist/costs", "/wunschliste"), "/remote/c2/wishlist/costs");
    assert.equal(apiPath("/sizzle/wishes", "/sizzle"), "/remote/c2/sizzle/wishes");
    assert.equal(apiPath("/manufacturers", "/wunschliste"), "/remote/c2/manufacturers");
    assert.equal(apiPath("/inventories", "/wunschliste"), "/inventories");
    assert.equal(apiPath("/group-order/c2/takeover", "/wunschliste"), "/group-order/c2/takeover");
    assert.equal(apiPath("/wishlist", "/spools"), "/wishlist");
  });
});
