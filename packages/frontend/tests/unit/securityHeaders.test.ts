import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { z } from "zod";
import "../../src/lib/zodConfig.js";

// eslint-disable-next-line security/detect-non-literal-fs-filename -- feste Dateien dieses Projekts
const read = (name: string): string => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

describe("Schutzvorgaben der Oberflaeche", () => {
  const headers = read("security-headers.conf");
  const nginx = read("nginx.conf");

  it("erlaubt Skripte nur von der eigenen Adresse und verbietet das Einbetten", () => {
    const policy = /Content-Security-Policy "([^"]+)"/.exec(headers)?.[1] ?? "";
    for (const rule of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'"]) {
      assert.ok(policy.includes(rule), rule);
    }
    assert.ok(!policy.includes("unsafe-eval") && !/script-src/.test(policy), "Skripte bleiben bei default-src");
    for (const header of ["X-Frame-Options \"DENY\"", "X-Content-Type-Options \"nosniff\"", "Referrer-Policy \"no-referrer\""]) {
      assert.ok(headers.includes(header), header);
    }
  });

  it("haengt die Vorgaben an jede Stelle, die Dateien ausliefert, und verschweigt die nginx-Version", () => {
    assert.match(nginx, /server_tokens off;/);
    const blocks = nginx.split(/^ *location /m).slice(1);
    const delivering = blocks.filter((block) => !block.includes("proxy_pass"));
    assert.equal(delivering.length, 3);
    for (const block of delivering) {
      assert.match(block, /include \/etc\/nginx\/security-headers\.conf;/, block.split("\n")[0]);
    }
    assert.match(read("Dockerfile"), /COPY packages\/frontend\/security-headers\.conf \/etc\/nginx\/security-headers\.conf/);
  });

  it("laesst zod keinen Programmcode aus Texten erzeugen, schon bevor die Schemas geladen werden", () => {
    assert.equal(z.config().jitless, true);
    const main = read("src/main.tsx");
    assert.ok(main.indexOf("./lib/zodConfig.js") > -1 && main.indexOf("./lib/zodConfig.js") < main.indexOf("./App.js"));
  });
});
