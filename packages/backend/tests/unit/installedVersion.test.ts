/* eslint-disable security/detect-non-literal-fs-filename -- Testdateien liegen in einem selbst angelegten temporaeren Ordner. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { APP_VERSION } from "../../src/lib/appVersion.js";
import { INSTALLED_VERSION_FILE, writeInstalledVersion } from "../../src/lib/installedVersion.js";

describe("Merker fuer die installierte Version", () => {
  it("schreibt die laufende Version neben die Protokolldatei", async () => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), "filapilot-ver-"));
    try {
      await writeInstalledVersion(path.join(folder, "logs", "filapilot.log"));
      assert.equal(await fs.readFile(path.join(folder, "logs", INSTALLED_VERSION_FILE), "utf8"), APP_VERSION);
    } finally {
      await fs.rm(folder, { recursive: true, force: true });
    }
  });
});
