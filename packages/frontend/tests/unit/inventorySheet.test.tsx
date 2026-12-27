import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { buildInventorySheet } from "../../src/lib/inventorySheet.js";
import { InventorySheet } from "../../src/components/spools/InventorySheet.js";

// Nur die Felder, die die Inventurliste liest
const spool = (id: string, extra: Partial<SpoolWithRelations> = {}): SpoolWithRelations =>
  ({
    id,
    inventoryId: "micky",
    inventoryName: "Micky",
    manufacturerId: "bambu",
    manufacturerName: "Bambu Lab",
    materialId: "matte",
    materialName: "PLA Matte",
    colorName: "Schwarz",
    colorHex: "#000000",
    colorHex2: null,
    initialWeightG: 1000,
    remainingWeightG: 800,
    location: null,
    note: null,
    isRefill: false,
    openedAt: new Date("2026-01-01T00:00:00.000Z"),
    archivedAt: null,
    ...extra
  }) as SpoolWithRelations; // Test-Fixture: die uebrigen Felder werden hier nicht gelesen

const unopened = { openedAt: null, remainingWeightG: 1000 };
const titles = (spools: SpoolWithRelations[], isAll = false): string[] =>
  buildInventorySheet(spools, isAll, "de").groups.map((group) => [group.inventoryName, group.location, group.materialName].filter(Boolean).join(" · "));

describe("Inventurliste: Reihenfolge und Zusammenfassen", () => {
  it("ordnet nach Lagerort, ohne Lagerort dahinter nach Material", () => {
    const spools = [
      spool("1", { materialName: "PETG" }),
      spool("2", { location: "Regal 10" }),
      spool("3", { location: "Regal 2", materialName: "PETG" }),
      spool("4", { location: "Regal 2" }),
      spool("5")
    ];
    assert.deepEqual(titles(spools), ["Regal 2", "Regal 10", "PETG", "PLA Matte"]);
    assert.deepEqual(buildInventorySheet(spools, false, "de").groups[0]?.rows.map((row) => row.materialName), ["PETG", "PLA Matte"]);
  });

  it("trennt in \"Alle Lager\" zuerst nach Lager", () => {
    const spools = [spool("1", { location: "Regal A" }), spool("2", { inventoryId: "petra", inventoryName: "Petra", location: "Regal A" })];
    assert.deepEqual(titles(spools, true), ["Micky · Regal A", "Petra · Regal A"]);
    assert.deepEqual(titles(spools), ["Regal A"]);
  });

  it("zaehlt gleiche ungeoeffnete Spulen in einer Zeile, angebrochene einzeln", () => {
    const sheet = buildInventorySheet(
      [
        spool("1", { ...unopened, note: "Petra" }),
        spool("2", { ...unopened }),
        spool("3", { ...unopened, isRefill: true }),
        spool("4", { remainingWeightG: 300 }),
        spool("5")
      ],
      false,
      "de"
    );
    const rows = sheet.groups[0]?.rows ?? [];
    assert.deepEqual(rows.map((row) => [row.opened, row.count, row.remainingWeightG, row.isRefill]), [
      [true, 1, 300, false],
      [true, 1, 800, false],
      [false, 2, 1000, false],
      [false, 1, 1000, true]
    ]);
    assert.equal(rows[2]?.note, "Petra");
    assert.equal(sheet.spoolCount, 5);
  });

  it("laesst archivierte Spulen weg", () => {
    const sheet = buildInventorySheet([spool("1", { archivedAt: new Date() })], false, "de");
    assert.equal(sheet.spoolCount, 0);
    assert.deepEqual(sheet.groups, []);
  });
});

describe("Inventurliste: Blatt", () => {
  const html = renderToStaticMarkup(
    <InventorySheet
      sheet={buildInventorySheet([spool("1", { colorName: "Grasgrün", note: "Petra Schule" }), spool("2", { ...unopened }), spool("3", { ...unopened })], false, "de")}
      title="Micky"
      totalCount={57}
      today={new Date("2026-12-27T12:00:00.000Z")}
    />
  );

  it("nennt Lager, Stand und dass es nur eine Auswahl ist", () => {
    assert.ok(html.includes("Inventur – Micky"));
    assert.ok(html.includes("27.12.2026"));
    assert.ok(html.includes("3 von 57 Spulen"));
  });

  it("hat je Zeile ein Kaestchen, die Zaehlzeile und Platz fuer Fundstuecke", () => {
    assert.equal(html.match(/data-check/g)?.length, 2);
    assert.equal(html.match(/data-blank/g)?.length, 6);
    assert.ok(html.includes("Grasgrün"));
    assert.ok(html.includes("800 g"));
    assert.ok(html.includes("Petra Schule"));
    assert.ok(html.includes("2 Stück"));
    assert.ok(html.includes("gezählt:"));
  });
});
