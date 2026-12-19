import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import request from "supertest";
import winston from "winston";
import { createApp } from "../../src/app.js";
import { logger } from "../../src/logger.js";

describe("Betrieb", () => {
  it("begrenzt die Logdatei auf 5 x 5 MB", () => {
    const file = logger.transports.find((transport) => transport instanceof winston.transports.File);
    assert.ok(file instanceof winston.transports.File);
    assert.equal(file.maxsize, 5 * 1024 * 1024);
    assert.equal(file.maxFiles, 5);
  });

  it("nennt in der Zustandsabfrage die installierte Version", async () => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- die package.json dieses Projekts
    const root = JSON.parse(readFileSync(new URL("../../../../package.json", import.meta.url), "utf8")) as { version: string };
    const res = await request(createApp()).get("/api/health");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, { status: "ok", version: root.version });
  });
});
