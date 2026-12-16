import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { createInventoryWithMembers, createLoggedInUser, resetInventoryData, type TestUser } from "../helpers/fixtures.js";

// Lagervorschlag beim Anlegen der Spulen: das Lager der Person, von der der Wunsch stammt
describe("Wunschliste: Lagervorschlag je Person", () => {
  const app = createApp();
  let micky: TestUser;
  let marcus: TestUser;
  let tom: TestUser;
  let kim: TestUser;
  let gast: TestUser;
  const lager: Record<string, string> = {};

  // Vorschlag (Lager-Name) je Person, wie ihn die Vorschau fuer "viewer" liefert
  async function suggestions(viewer: TestUser): Promise<Record<string, string | null>> {
    const res = await request(app).get("/api/wishlist/stock-preview").set("Cookie", viewer.cookie);
    assert.equal(res.status, 200);
    const names = new Map<string, string>(res.body.data.inventories.map((entry: { id: string; name: string }) => [entry.id, entry.name]));
    return Object.fromEntries(
      res.body.data.entries.map((entry: { addedByName: string; suggestedInventoryId: string | null }) => [
        entry.addedByName,
        entry.suggestedInventoryId === null ? null : (names.get(entry.suggestedInventoryId) ?? "unbekannt")
      ])
    );
  }

  before(async () => {
    await resetInventoryData();
    await prisma.wishlistItem.deleteMany();
    micky = await createLoggedInUser(app, "sugmicky", "ADMIN");
    marcus = await createLoggedInUser(app, "sugmarcus");
    tom = await createLoggedInUser(app, "sugtom");
    kim = await createLoggedInUser(app, "sugkim");
    gast = await createLoggedInUser(app, "suggast");
    // Wer ein Lager anlegt, ist dort Besitzer: micky steht deshalb ueberall mit drin
    const create = async (name: string, members: { userId: string; role: "OWNER" | "EDITOR" }[]) => {
      lager[name] = (await createInventoryWithMembers(name, members)).id;
    };
    const owner = (user: TestUser) => ({ userId: user.id, role: "OWNER" as const });
    await create("Sugmarcus", [owner(micky), owner(marcus)]);
    await create("Lager Sugmicky", [owner(micky)]);
    await create("Gemeinschaft", [owner(micky), owner(tom)]);
    await create("Werkstatt", [owner(tom)]);
    await create("Sugkims Regal", [owner(micky)]);
    for (const user of [micky, marcus, tom, kim, gast]) {
      await prisma.wishlistItem.create({ data: { title: `Wunsch ${user.username}`, inOrder: true, addedByUserId: user.id, addedByName: user.username } });
    }
  });

  after(async () => {
    await prisma.wishlistItem.deleteMany();
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("nimmt das Lager mit dem Namen der Person, auch wenn ein anderes davor sortiert", async () => {
    const result = await suggestions(micky);
    assert.equal(result.sugmicky, "Lager Sugmicky");
    assert.equal(result.sugmarcus, "Sugmarcus");
  });

  it("findet das benannte Lager auch ohne Mitgliedschaft der Person (Mehrzahl-s zaehlt nicht)", async () => {
    assert.equal((await suggestions(micky)).sugkim, "Sugkims Regal");
  });

  it("ohne passenden Namen: das Lager, das der Person am ehesten allein gehoert", async () => {
    assert.equal((await suggestions(micky)).sugtom, "Werkstatt");
  });

  it("ohne eigenes Lager: kein Vorschlag", async () => {
    assert.equal((await suggestions(micky)).suggast, null);
  });

  it("schlaegt nie ein Lager vor, in das der Anfragende nicht schreiben darf", async () => {
    const result = await suggestions(marcus);
    // micky ist Mitglied in "Sugmarcus" - das eigene Lager von micky darf marcus nicht bearbeiten, also nicht "Lager Sugmicky"
    assert.deepEqual(result, { sugmicky: "Sugmarcus", sugmarcus: "Sugmarcus", sugtom: null, sugkim: null, suggast: null });
  });
});
