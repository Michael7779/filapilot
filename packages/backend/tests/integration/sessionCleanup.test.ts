import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../src/app.js";
import { prisma } from "../../src/prisma.js";
import { deleteExpiredSessions } from "../../src/services/sessionCleanup.js";
import { createLoggedInUser, resetInventoryData } from "../helpers/fixtures.js";

describe("Aufraeumen abgelaufener Anmeldungen", () => {
  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("loescht nur abgelaufene Sitzungen", async () => {
    await resetInventoryData();
    const user = await createLoggedInUser(createApp(), "aufraeumer");
    await prisma.session.create({ data: { userId: user.id, tokenHash: "abgelaufen", expiresAt: new Date(Date.now() - 1000) } });
    assert.equal(await deleteExpiredSessions(), 1);
    assert.equal(await prisma.session.count({ where: { userId: user.id } }), 1);
  });
});
