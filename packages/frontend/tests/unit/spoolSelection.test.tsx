import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { countNotesTooLong, nextNote, type SpoolWithRelations } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { EMPTY_BULK_EDIT_VALUES, readBulkEditValues } from "../../src/lib/bulkEditForm.js";
import { setIds, summarizeSelection } from "../../src/lib/spoolSelection.js";
import { wishlistCandidates } from "../../src/lib/spoolWishlist.js";
import { ListView } from "../../src/components/SpoolListView.js";
import { SpoolSelectionBar } from "../../src/components/spools/SpoolSelectionBar.js";

// Nur die Felder, die Auswahl und Liste lesen
const spool = (id: string, extra: Partial<SpoolWithRelations> = {}): SpoolWithRelations =>
  ({
    id,
    inventoryId: "lager",
    manufacturerId: "bambu",
    manufacturerName: "Bambu Lab",
    materialId: "matte",
    materialName: "PLA Matte",
    colorName: "Farbe " + id,
    colorHex: "#000000",
    colorHex2: null,
    initialWeightG: 1000,
    remainingWeightG: 800,
    purchasePriceCents: null,
    purchasedAt: null,
    location: null,
    tareWeightG: null,
    note: null,
    customFields: {},
    openedAt: null,
    archivedAt: null,
    archiveReason: null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    lastModifiedAt: null,
    ...extra
  }) as SpoolWithRelations; // Test-Fixture: die uebrigen Felder werden hier nicht gelesen

const noop = (): void => undefined;
const handlers = {
  canEdit: true,
  onEdit: noop,
  onArchive: noop,
  onLabel: noop,
  onDelete: noop,
  onHistory: noop,
  onAddToWishlist: noop,
  onDrying: noop,
  onWeigh: noop,
  onMarkOpened: noop,
  onMove: noop,
  wishlistedIds: new Set<string>()
};
const list = (selected?: ReadonlySet<string>) =>
  renderToStaticMarkup(
    <ListView
      spools={[spool("a"), spool("b")]}
      materials={[]}
      isAll={false}
      customFieldDefinitions={[]}
      selection={selected && { selected, onToggle: noop, onToggleAll: noop }}
      {...handlers}
    />
  );
const checkboxes = (html: string): string[] => html.match(/<input type="checkbox"[^>]*>/g) ?? [];

describe("Listenansicht: Spulen markieren", () => {
  it("hat ohne Auswahlmoeglichkeit keine Haekchen (Betrachter, Alle Lager)", () => {
    assert.equal(checkboxes(list()).length, 0);
  });

  it("hat ein Haekchen je Spule und eines fuer alle angezeigten", () => {
    const boxes = checkboxes(list(new Set(["b"])));
    assert.equal(boxes.length, 3);
    assert.deepEqual(boxes.map((box) => box.includes('checked=""')), [false, false, true]);
    assert.match(boxes[0] ?? "", /aria-label="Alle angezeigten Spulen markieren"/);
    assert.match(boxes[1] ?? "", /aria-label="Farbe a markieren"/);
  });

  it("hakt das Kopf-Haekchen an, wenn alle angezeigten markiert sind", () => {
    assert.match(checkboxes(list(new Set(["a", "b"])))[0] ?? "", /checked=""/);
  });
});

describe("Auswahl", () => {
  const spools = [spool("a"), spool("b", { openedAt: new Date() }), spool("c", { archivedAt: new Date() })];

  it("setzt und entfernt mehrere Markierungen auf einmal", () => {
    assert.deepEqual([...setIds(new Set(["a"]), ["b", "c"], true)], ["a", "b", "c"]);
    assert.deepEqual([...setIds(new Set(["a", "b"]), ["a"], false)], ["b"]);
  });

  it("zaehlt, worauf sich jede Aktion auswirkt und was gerade nicht sichtbar ist", () => {
    const summary = summarizeSelection(spools, new Set(["a", "b", "c", "weg"]), ["a"]);
    assert.deepEqual(summary.chosen.map((entry) => entry.id), ["a", "b", "c"]);
    assert.equal(summary.hidden, 2);
    assert.equal(summary.openable.length, 2);
    assert.equal(summary.archivable.length, 2);
    assert.equal(summary.restorable.length, 1);
  });

  it("setzt je Filament nur einen Wunsch und keinen, der schon auf der Wunschliste steht", () => {
    const red = spool("r1", { colorName: "Rot" });
    const sameRed = spool("r2", { colorName: "rot" });
    const petg = spool("p", { colorName: "Rot", materialId: "petg" });
    const listed = spool("g", { colorName: "Gelb" });
    assert.deepEqual(wishlistCandidates([red, sameRed, petg, listed], new Set(["g"])).map((entry) => entry.id), ["r1", "p"]);
  });
});

describe("Leiste der Sammelaktionen", () => {
  const bar = (selected: string[], shown: string[]) =>
    renderToStaticMarkup(
      <SpoolSelectionBar
        summary={summarizeSelection([spool("a"), spool("b", { openedAt: new Date() })], new Set(selected), shown)}
        filteredCount={2}
        busy={false}
        onSelectFiltered={noop}
        onClear={noop}
        onMove={noop}
        onNote={noop}
        onDetails={noop}
        onWishlist={noop}
        onState={noop}
      />
    );

  it("erscheint erst, wenn etwas markiert ist", () => {
    assert.equal(bar([], ["a", "b"]), "");
  });

  it("nennt Anzahl und Unsichtbares und bietet die Aktionen an", () => {
    const html = bar(["a"], ["b"]);
    assert.match(html, /1 markiert/);
    assert.match(html, /1 davon gerade nicht sichtbar/);
    for (const label of ["In anderes Lager", "Notiz", "Angaben", "Auf die Wunschliste", "Als geöffnet", "Archivieren", "Auswahl aufheben"]) {
      assert.ok(html.includes(label), `${label} fehlt`);
    }
    assert.doesNotMatch(html, /Wiederherstellen/);
  });

  it("sperrt \"Als geöffnet\", wenn alle markierten schon geöffnet sind", () => {
    assert.match(bar(["b"], ["b"]), /<button[^>]*disabled=""[^>]*>Als geöffnet/);
  });
});

describe("Sammel-Notiz und Kaufdatum", () => {
  it("haengt denselben Text nicht zweimal an und zaehlt zu lange Notizen", () => {
    assert.equal(nextNote("Petra; Schule", { mode: "append", text: "Schule" }), "Petra; Schule");
    assert.equal(nextNote(null, { mode: "append", text: "Schule" }), "Schule");
    assert.equal(countNotesTooLong([{ note: "x".repeat(499) }, { note: null }], { mode: "append", text: "ab" }), 1);
  });

  it("uebernimmt das Kaufdatum aus dem Formular", () => {
    assert.deepEqual(readBulkEditValues({ ...EMPTY_BULK_EDIT_VALUES, purchasedAt: "2026-12-01" }), { kind: "ok", changes: { purchasedAt: "2026-12-01" } });
  });
});
