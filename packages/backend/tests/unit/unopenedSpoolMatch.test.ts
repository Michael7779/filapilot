import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findUnopenedCandidates, findUnopenedMatch } from "../../src/services/unopenedSpoolMatch.js";

function fakeDb(spools: { id: string; colorHex: string | null }[]) {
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

describe("findUnopenedCandidates (Rueckfrage beim Abgleich)", () => {
  const spool = (id: string, colorHex: string | null, colorName = id) => ({ id, colorHex, colorName });
  const db = (spools: ReturnType<typeof spool>[]) =>
    ({ spool: { findMany: async () => spools } }) as unknown as Parameters<typeof findUnopenedCandidates>[0];

  it("bietet aehnliche Farben an, die naechste zuerst, und kennzeichnet (fast) gleiche Farben", async () => {
    const result = await findUnopenedCandidates(
      db([spool("dunkelgrau", "#202020"), spool("schwarz", "#050505"), spool("schwarz2", "#000000")]),
      "inv1",
      "m1",
      "mat1",
      "#000000"
    );
    assert.deepEqual(
      result.map((entry) => [entry.id, entry.closeColor]),
      [
        ["schwarz2", true],
        ["schwarz", true],
        ["dunkelgrau", false]
      ]
    );
  });

  it("laesst deutlich andere Farben weg (Schwarz gegen Weiss und Rot)", async () => {
    const result = await findUnopenedCandidates(db([spool("weiss", "#FFFFFF"), spool("rot", "#FF0000")]), "inv1", "m1", "mat1", "#000000");
    assert.deepEqual(result, []);
  });

  it("bietet Spulen ohne bekannte Farbe an (ans Ende, nie als gleiche Farbe), ebenso alle, wenn die Cloud-Farbe fehlt", async () => {
    const unknown = await findUnopenedCandidates(db([spool("ohne", null), spool("schwarz", "#000000")]), "inv1", "m1", "mat1", "#000000");
    assert.deepEqual(
      unknown.map((entry) => [entry.id, entry.closeColor]),
      [
        ["schwarz", true],
        ["ohne", false]
      ]
    );
    const noCloudColor = await findUnopenedCandidates(db([spool("rot", "#FF0000"), spool("weiss", "#FFFFFF")]), "inv1", "m1", "mat1", null);
    assert.deepEqual(noCloudColor.map((entry) => [entry.id, entry.closeColor]), [
      ["rot", false],
      ["weiss", false]
    ]);
  });

  it("nennt hoechstens zehn Spulen", async () => {
    const many = Array.from({ length: 14 }, (_, index) => spool("s" + index, "#000000"));
    assert.equal((await findUnopenedCandidates(db(many), "inv1", "m1", "mat1", "#000000")).length, 10);
  });
});
