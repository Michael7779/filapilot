import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findUnopenedMatch, rankByColor } from "../../src/services/unopenedSpoolMatch.js";

function fakeDb(spools: { id: string; colorHex: string | null; colorName?: string }[]) {
  return {
    spool: {
      findMany: async () => spools
    }
  } as unknown as Parameters<typeof findUnopenedMatch>[0];
}

describe("findUnopenedMatch", () => {
  it("findet eine exakt gleiche Farbe weiterhin (Abstand 0)", async () => {
    const db = fakeDb([{ id: "s1", colorHex: "#FFFFFF" }]);
    const match = await findUnopenedMatch(db, "inv1", "m1", "mat1", "#FFFFFF");
    assert.deepEqual(match, { id: "s1" });
  });

  it("findet eine minimal abweichende Farbe (von Hand #FFFFFF, Cloud meldet #F5F5F0)", async () => {
    const db = fakeDb([{ id: "s1", colorHex: "#FFFFFF" }]);
    const match = await findUnopenedMatch(db, "inv1", "m1", "mat1", "#F5F5F0");
    assert.deepEqual(match, { id: "s1" });
  });

  it("lehnt eine deutlich andere Farbe ab (Weiss vs. Beige)", async () => {
    const db = fakeDb([{ id: "s1", colorHex: "#FFFFFF" }]);
    const match = await findUnopenedMatch(db, "inv1", "m1", "mat1", "#D8C3A0");
    assert.equal(match, null);
  });

  it("waehlt unter gleich benannten Rollen die erste (aelteste) - sie sind austauschbar", async () => {
    const db = fakeDb([
      { id: "s1", colorHex: "#FFFFFF", colorName: "Weiß" },
      { id: "s2", colorHex: "#FFFFFF", colorName: "weiß" }
    ]);
    assert.deepEqual(await findUnopenedMatch(db, "inv1", "m1", "mat1", "#FFFFFF"), { id: "s1" });
  });

  it("gibt bei mehreren Kandidaten innerhalb der Toleranz null zurueck (mehrdeutig)", async () => {
    const db = fakeDb([
      { id: "s1", colorHex: "#FFFFFF" },
      { id: "s2", colorHex: "#F5F5F0" }
    ]);
    const match = await findUnopenedMatch(db, "inv1", "m1", "mat1", "#FAFAFA");
    assert.equal(match, null);
  });

  it("sucht ohne bekannten Hex-Wert gar nicht erst", async () => {
    const db = fakeDb([{ id: "s1", colorHex: "#FFFFFF" }]);
    const match = await findUnopenedMatch(db, "inv1", "m1", "mat1", null);
    assert.equal(match, null);
  });
});

describe("rankByColor (Reihenfolge bei Rueckfrage und Aufraeumen)", () => {
  const spool = (id: string, colorHex: string | null, colorName = id) => ({ id, colorHex, colorName });

  it("bietet aehnliche Farben an, die naechste zuerst, und kennzeichnet (fast) gleiche Farben", () => {
    const result = rankByColor([spool("dunkelgrau", "#202020"), spool("schwarz", "#050505"), spool("schwarz2", "#000000")], "#000000");
    assert.deepEqual(
      result.map((entry) => [entry.id, entry.closeColor]),
      [
        ["schwarz2", true],
        ["schwarz", true],
        ["dunkelgrau", false]
      ]
    );
  });

  it("laesst deutlich andere Farben weg (Schwarz gegen Weiss und Rot)", () => {
    const result = rankByColor([spool("weiss", "#FFFFFF"), spool("rot", "#FF0000")], "#000000");
    assert.deepEqual(result, []);
  });

  it("bietet Spulen ohne bekannte Farbe an (ans Ende, nie als gleiche Farbe), ebenso alle, wenn die Cloud-Farbe fehlt", () => {
    const unknown = rankByColor([spool("ohne", null), spool("schwarz", "#000000")], "#000000");
    assert.deepEqual(
      unknown.map((entry) => [entry.id, entry.closeColor]),
      [
        ["schwarz", true],
        ["ohne", false]
      ]
    );
    const noCloudColor = rankByColor([spool("rot", "#FF0000"), spool("weiss", "#FFFFFF")], null);
    assert.deepEqual(noCloudColor.map((entry) => [entry.id, entry.closeColor]), [
      ["rot", false],
      ["weiss", false]
    ]);
  });

  it("nennt hoechstens zehn Spulen", () => {
    const many = Array.from({ length: 14 }, (_, index) => spool("s" + index, "#000000"));
    assert.equal((rankByColor(many, "#000000")).length, 10);
  });
});
