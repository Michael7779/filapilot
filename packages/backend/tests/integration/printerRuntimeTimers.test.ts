import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/prisma.js";
import { connectPrinter, disconnectPrinter, whenPrinterConnectStarted } from "../../src/services/printerRuntime.js";
import { createInventoryWithMembers, createPrinterIn, resetInventoryData } from "../helpers/fixtures.js";

// Timer, die den Prozess am Leben halten
const activeTimers = (): number => process.getActiveResourcesInfo().filter((name) => name === "Timeout").length;

describe("Drucker-Verbindungen und Prozessende", () => {
  before(async () => {
    await resetInventoryData();
  });

  after(async () => {
    await resetInventoryData();
    await prisma.$disconnect();
  });

  it("haelt den Prozess nicht allein durch den Takt eines periodischen Druckers am Leben", async () => {
    const inventory = await createInventoryWithMembers("Takt-Lager", []);
    const { id } = await createPrinterIn(inventory.id);
    const printer = await prisma.printer.update({ where: { id }, data: { connectionMode: "CLOUD", syncMode: "PERIODIC" } });

    const before = activeTimers();
    connectPrinter(printer);
    const after = activeTimers();
    await whenPrinterConnectStarted(id);
    disconnectPrinter(id);

    assert.equal(after, before);
  });
});
