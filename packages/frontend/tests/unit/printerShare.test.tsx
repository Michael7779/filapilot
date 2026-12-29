import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { AmsSlotView, BambuSyncQuestion, PrinterPublic, SpoolWithRelations } from "@filapilot/shared";
import i18n from "../../src/i18n/index.js";
import { AmsGraphic } from "../../src/components/AmsGraphic.js";
import { AmsSlotModal } from "../../src/components/AmsSlotModal.js";
import { BambuSyncQuestionsModal } from "../../src/components/BambuSyncQuestionsModal.js";
import { printerMenuItems } from "../../src/lib/printerMenu.js";
import { initialChoices, toAnswers } from "../../src/lib/syncChoices.js";
import { shareOptions } from "../../src/lib/shareOptions.js";
import { printerInventoryNote } from "../../src/lib/printerInventoryNote.js";

const nothing = (): void => undefined;

const spool = (id: string, inventoryId: string, inventoryName: string): SpoolWithRelations =>
  ({ id, inventoryId, inventoryName, materialName: "PLA", colorName: id }) as SpoolWithRelations;

const slot = (over: Partial<AmsSlotView> = {}): AmsSlotView => ({ slotIndex: 0, reportedMaterial: null, reportedColorHex: null, remainingPercent: null, spoolId: null, spoolLabel: null, ...over });

const modal = (value: AmsSlotView, editable: string[], shared = true): string =>
  renderToStaticMarkup(
    <AmsSlotModal
      title="Slot 1"
      slot={value}
      spools={[spool("Rot", "micky", "Micky"), spool("Blau", "petra", "Petra")]}
      editableInventoryIds={editable}
      showInventory={shared}
      busy={false}
      error={null}
      onAssign={nothing}
      onClose={nothing}
    />
  );

describe("Fach eines geteilten Druckers", () => {
  it("bietet die Spulen aller bearbeitbaren Lager mit Lager-Angabe an", () => {
    const html = modal(slot(), ["micky", "petra"]);
    assert.match(html, />PLA Rot · Lager Micky</);
    assert.match(html, />PLA Blau · Lager Petra</);
  });

  it("bietet ohne Recht im anderen Lager dessen Spulen nicht an", () => {
    const html = modal(slot(), ["petra"]);
    assert.doesNotMatch(html, /PLA Rot/);
    assert.match(html, /PLA Blau/);
  });

  it("zeigt bei einer fremden Spule im Fach nur 'ersetzen', nicht 'leeren'", () => {
    const html = modal(slot({ spoolId: "Rot", spoolLabel: "PLA Rot", inventoryId: "micky", inventoryName: "Micky" }), ["petra"]);
    assert.match(html, /aus dem Lager „Micky“/);
    assert.doesNotMatch(html, /Keine Spule/);
    assert.match(html, /<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it("laesst auch in unbelegten Faechern Platz fuer die Lager-Zeile, damit die Rollen auf einer Hoehe stehen", () => {
    const occupied = slot({ spoolId: "Rot", spoolLabel: "PLA Rot", inventoryId: "micky", inventoryName: "Micky" });
    const html = renderToStaticMarkup(<AmsGraphic slots={[occupied]} units={[0]} activeSlotIndex={null} humidity={[]} />);
    assert.equal(html.match(/data-inventory-line/g)?.length, 5);
    assert.doesNotMatch(renderToStaticMarkup(<AmsGraphic slots={[slot()]} units={[0]} activeSlotIndex={null} humidity={[]} />), /data-inventory-line/);
  });

  it("nennt ohne geteilten Drucker kein Lager", () => {
    assert.match(modal(slot(), ["micky"], false), />PLA Rot</);
  });
});

const question = (over: Partial<BambuSyncQuestion> = {}): BambuSyncQuestion => ({
  cloudId: "c1",
  label: "Bambu Lab PLA Basic Schwarz",
  colorHex: "#000000",
  remainingG: 1000,
  totalG: 1000,
  candidates: [],
  others: [],
  targets: [
    { inventoryId: "micky", name: "Micky" },
    { inventoryId: "petra", name: "Petra" }
  ],
  ...over
});

const candidate = (spoolId: string, inventoryName: string) => ({
  spoolId,
  label: "Schwarz",
  colorHex: "#000000",
  closeColor: true,
  archived: false,
  exact: true,
  openedRemainingG: null,
  purchasedAt: null,
  purchasePriceCents: null,
  location: null,
  inventoryName
});

describe("Rueckfrage bei geteiltem Drucker", () => {
  it("fragt, in welches Lager die neue Spule soll, und waehlt nichts vor", () => {
    const html = renderToStaticMarkup(<BambuSyncQuestionsModal inventoryId="micky" questions={[question()]} onDone={nothing} onLater={nothing} />);
    assert.match(html, /neue Spule im Lager „Micky“ anlegen/);
    assert.match(html, /neue Spule im Lager „Petra“ anlegen/);
    assert.match(html, /von mehreren Lagern genutzt/);
    assert.doesNotMatch(html, /checked=""/);
    assert.match(html, /<button[^>]*disabled=""[^>]*>Übernehmen/);
  });

  it("nennt bei vorhandenen Spulen ihr Lager und waehlt nur vor, wenn alle passenden im selben Lager liegen", () => {
    const one = question({ candidates: [candidate("a", "Petra")] });
    assert.deepEqual(initialChoices([one]), { c1: "a" });
    assert.match(renderToStaticMarkup(<BambuSyncQuestionsModal inventoryId="micky" questions={[one]} onDone={nothing} onLater={nothing} />), /Lager Petra/);
    assert.deepEqual(initialChoices([question({ candidates: [candidate("a", "Petra"), candidate("b", "Micky")] })]), { c1: "" });
  });

  it("schickt zur neuen Spule das gewaehlte Lager mit", () => {
    const questions = [question(), question({ cloudId: "c2" })];
    assert.deepEqual(toAnswers(questions, { c1: "new:petra", c2: "a" }), { decisions: { c1: null, c2: "a" }, targets: { c1: "petra" } });
  });

  it("bleibt ohne Teilen bei 'neu anlegen' als Vorauswahl", () => {
    const plain: BambuSyncQuestion = { cloudId: "c1", label: "Bambu Lab PLA Basic Schwarz", colorHex: "#000000", remainingG: 1000, totalG: 1000, candidates: [], others: [] };
    assert.deepEqual(initialChoices([plain]), { c1: "new" });
    assert.deepEqual(toAnswers([plain], { c1: "new" }), { decisions: { c1: null } });
  });
});

describe("Teilen-Dialog und Menue", () => {
  const printer = { id: "p1", inventoryId: "micky", sharedInventoryIds: ["gast", "unsichtbar"] } as PrinterPublic;
  const inventory = (id: string, role: "OWNER" | "EDITOR" | "VIEWER") => ({ id, name: id, role });

  it("bietet andere Lager an, in denen man Besitzer ist, und die schon geteilten", () => {
    const options = shareOptions(printer, [inventory("micky", "OWNER"), inventory("petra", "OWNER"), inventory("gast", "VIEWER"), inventory("fremd", "EDITOR")], "de");
    assert.deepEqual(options.map((option) => option.id), ["gast", "petra"]);
  });

  it("zeigt 'Mit Lager teilen' nur, wenn man es darf", () => {
    const base = { hasCamera: false, cameraHidden: false, onHideCamera: nothing };
    assert.deepEqual(printerMenuItems(base), []);
    assert.deepEqual(printerMenuItems({ ...base, onChangeConnection: nothing, onShare: nothing, onMove: nothing }).map((item) => item.key), ["changeConnection", "share", "move"]);
  });
});

describe("Zeile ueber der Drucker-Karte", () => {
  const inventories = [
    { id: "micky", name: "Micky" },
    { id: "petra", name: "Petra" },
    { id: "gast", name: "Gast" }
  ];
  const line = (selectedId: string, sharedInventoryIds: string[]): string | null =>
    printerInventoryNote({ inventoryId: "micky", inventoryName: "Micky", sharedInventoryIds }, selectedId, inventories, i18n.t);

  it("nennt beim Besitzer wie beim Mitnutzer das Wort Lager und den Namen in Anfuehrungszeichen", () => {
    assert.equal(line("micky", ["petra"]), "Geteilt mit Lager „Petra“");
    assert.equal(line("petra", ["petra"]), "Geteilt aus Lager „Micky“");
  });

  it("setzt bei mehreren Lagern die Mehrzahl und jeden Namen einzeln in Anfuehrungszeichen", () => {
    assert.equal(line("micky", ["petra", "gast"]), "Geteilt mit Lagern „Petra“, „Gast“");
  });

  it("zeigt in der Uebersicht nur den Lagernamen und ohne Teilen nichts", () => {
    assert.equal(line("all", ["petra"]), "Micky");
    assert.equal(line("micky", []), null);
  });
});
