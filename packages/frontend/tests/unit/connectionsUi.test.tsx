import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  groupWishlistByManufacturer,
  type Inventory,
  type RemoteSource,
  type SizzleWish,
  type SpoolWithRelations,
  type WishlistItem
} from "@filapilot/shared";
import i18n from "../../src/i18n/index.js";
import { AmsSlotTile } from "../../src/components/AmsSlotTile.js";
import { SizzleWishRow } from "../../src/components/SizzleWishRow.js";
import { WishlistItemRow } from "../../src/components/WishlistItemRow.js";
import { WishlistOrderLineRow } from "../../src/components/WishlistOrderLineRow.js";
import { archivedLabelKey } from "../../src/lib/archivedLabel.js";
import { printerInventoryNote } from "../../src/lib/printerInventoryNote.js";
import { summarizeSelection } from "../../src/lib/spoolSelection.js";
import { readTransferFile } from "../../src/lib/transferFile.js";
import { resolveContext } from "../../src/stores/useInventoryStore.js";

const noop = (): void => undefined;

function inventory(id: string): Inventory {
  return { id, name: id, color: "#2F6FED", defaultLocation: null, tareWeightEnabled: false, role: "EDITOR", spoolCount: 0, printerCount: 0, memberCount: 1 };
}

function source(connectionId: string, available: boolean, ids: string[]): RemoteSource {
  return { connectionId, name: connectionId, available, message: null, me: null, inventories: ids.map(inventory) };
}

const wish: WishlistItem = {
  id: "w1",
  kind: "FILAMENT",
  shopUrl: null,
  title: "Bambu Lab PLA Matte Zitronengelb",
  note: null,
  quantity: 1,
  status: "OPEN",
  delivery: "SPOOL",
  stockedAt: null,
  inOrder: true,
  unitPriceCents: null,
  manufacturerId: "m1",
  manufacturerName: "Bambu Lab",
  materialId: "p1",
  materialName: "PLA Matte",
  colorName: "Zitronengelb",
  colorHex: "#F7D959",
  addedByUserId: "fremd",
  addedByName: "tom",
  createdAt: new Date("2026-12-01T10:00:00Z"),
  updatedByName: null,
  updatedAt: new Date("2026-12-01T10:00:00Z")
};

describe("Lager-Umschalter mit verbundenen Installationen", () => {
  const own = [inventory("eigen")];

  it("zeigt das gemerkte Lager der anderen Installation samt ihren Lagern", () => {
    const context = resolveContext(own, [source("c1", true, ["a", "b"])], { connectionId: "c1", id: "b" });
    assert.equal(context.remote?.connectionId, "c1");
    assert.equal(context.selectedId, "b");
    assert.deepEqual(context.inventories.map((entry) => entry.id), ["a", "b"]);
  });

  it("faellt auf die eigenen Lager zurueck, wenn die andere Installation nicht erreichbar ist", () => {
    const context = resolveContext(own, [source("c1", false, [])], { connectionId: "c1", id: "b" });
    assert.equal(context.remote, null);
    assert.equal(context.selectedId, "eigen");
  });

  it("zeigt ohne eigenes Lager gleich das erste freigegebene", () => {
    const context = resolveContext([], [source("c1", true, ["a"])], { connectionId: null, id: null });
    assert.equal(context.remote?.connectionId, "c1");
    assert.equal(context.selectedId, "a");
  });
});

describe("Geteilter Drucker und fremde Sammelbestellung", () => {
  it("zeigt ein fremdes Fach nur als belegt und macht es nicht antippbar", () => {
    const slot = { slotIndex: 0, reportedMaterial: null, reportedColorHex: null, remainingPercent: null, spoolId: null, spoolLabel: null, occupied: true };
    const html = renderToStaticMarkup(<AmsSlotTile slot={slot} loaded={false} pending={false} selected={false} mismatch={false} onSelect={noop} />);
    assert.ok(html.includes(i18n.t("printers.ams.occupied")));
    assert.doesNotMatch(html, /<button/);
  });

  it("nennt kein Lager, dessen Name nicht freigegeben ist", () => {
    const printer = { inventoryId: "verborgen", inventoryName: "", sharedInventoryIds: ["a"] };
    assert.equal(printerInventoryNote(printer, "a", [inventory("a")], i18n.t), null);
  });

  it("sperrt den Status fremder Wuensche", () => {
    const props = { item: wish, canEdit: false, onStatus: noop, onEdit: noop, onRemove: noop };
    assert.match(renderToStaticMarkup(<WishlistItemRow {...props} canManage={false} />), /<select disabled=""/);
    assert.doesNotMatch(renderToStaticMarkup(<WishlistItemRow {...props} />), /<select disabled=""/);
  });

  it("sperrt in der Bestellliste Auswahl und Status fremder Positionen", () => {
    const line = groupWishlistByManufacturer([wish], "de")[0]?.lines[0];
    assert.ok(line);
    const props = { line, canEdit: () => false, suggestionCents: null, onBulk: noop, onEdit: noop, onRemove: noop };
    const locked = renderToStaticMarkup(<WishlistOrderLineRow {...props} canManage={() => false} />);
    assert.match(locked, /type="checkbox" disabled=""/);
    assert.equal(locked.match(/<select disabled=""/g)?.length, 2);
    assert.doesNotMatch(renderToStaticMarkup(<WishlistOrderLineRow {...props} />), /disabled=""/);
  });

  it("laesst bei SizzleBrothers Status und Bestellliste beim Gastgeber", () => {
    const sizzle: SizzleWish = {
      id: "s1",
      product: { id: "p", productKey: "k", title: "PETG", variantTitle: null, productType: null, imageUrl: null, url: "https://shop.example/p", priceCents: 1000, available: true, active: true },
      quantity: 1,
      note: null,
      status: "OPEN",
      inOrder: false,
      unitPriceCents: null,
      addedByUserId: "ich",
      addedByName: "anna",
      createdAt: new Date("2026-12-01T10:00:00Z"),
      updatedByName: null,
      updatedAt: new Date("2026-12-01T10:00:00Z")
    };
    const props = { wish: sizzle, canEdit: true, onStatus: noop, onInOrder: noop, onEdit: noop, onRemove: noop };
    const html = renderToStaticMarkup(<SizzleWishRow {...props} readOnlyOrder />);
    assert.doesNotMatch(html, /type="checkbox"/);
    assert.match(html, /<select disabled=""/);
  });
});

describe("Abgegebene Spulen", () => {
  it("heissen abgegeben statt archiviert", () => {
    assert.equal(i18n.t(archivedLabelKey("TRANSFERRED")), "Abgegeben");
    assert.equal(i18n.t(archivedLabelKey("CLOUD_REMOVED")), "In Cloud entfernt");
    assert.equal(i18n.t(archivedLabelKey("MANUAL")), "Archiviert");
  });

  it("lassen sich nicht gesammelt wiederherstellen", () => {
    const spools = (["MANUAL", "TRANSFERRED"] as const).map(
      (reason) => ({ id: reason, archivedAt: new Date(), archiveReason: reason, openedAt: null, remainingWeightG: 0, initialWeightG: 1000 }) as unknown as SpoolWithRelations
    );
    const summary = summarizeSelection(spools, new Set(["MANUAL", "TRANSFERRED"]), ["MANUAL", "TRANSFERRED"]);
    assert.deepEqual(summary.restorable.map((spool) => spool.id), ["MANUAL"]);
  });
});

describe("Umzugsdatei", () => {
  const bundle = {
    format: "filapilot-transfer",
    version: 1,
    transferId: "6f0d0f3e-1f0b-4b0e-9a55-0c2b3f7a1d11",
    sourceName: "Zuhause",
    createdAt: "2026-12-29T10:00:00.000Z",
    inventory: null,
    manufacturers: [],
    materials: [],
    customFields: [],
    spools: [],
    printers: []
  };

  it("liest eine gespeicherte Datei samt Byte-Reihenfolge-Marke", async () => {
    const file = new File([`\uFEFF${JSON.stringify({ bundle, photos: {} })}`], "umzug.json");
    assert.equal((await readTransferFile(file)).bundle.sourceName, "Zuhause");
  });

  it("weist fremde Dateien und eingeschleuste Fotos ab", async () => {
    await assert.rejects(readTransferFile(new File(["{}"], "x.json")));
    const bad = { bundle, photos: { [bundle.transferId]: "data:text/html;base64,PHNjcmlwdD4=" } };
    await assert.rejects(readTransferFile(new File([JSON.stringify(bad)], "x.json")));
  });
});
