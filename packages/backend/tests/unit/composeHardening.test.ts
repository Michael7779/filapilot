import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// eslint-disable-next-line security/detect-non-literal-fs-filename -- feste Datei dieses Projekts
const compose = readFileSync(new URL("../../../../docker-compose.yml", import.meta.url), "utf8").replace(/\r\n/g, "\n");

// Der Abschnitt eines Dienstes: ab "  name:" bis zum naechsten Dienst oder Hauptabschnitt
function service(name: string): string {
  const start = compose.indexOf(`\n  ${name}:\n`);
  assert.ok(start > -1, `Dienst ${name} fehlt`);
  const rest = compose.slice(start + name.length + 5);
  const end = rest.search(/^(?: {2}\S|\S)/m);
  return end === -1 ? rest : rest.slice(0, end);
}

describe("Absicherung der Container (docker-compose.yml)", () => {
  it("verbietet jedem Dienst, zusaetzliche Rechte zu erlangen", () => {
    for (const name of ["postgres", "backend", "frontend"]) {
      assert.match(service(name), /security_opt:\n {6}- no-new-privileges:true\n/, name);
    }
  });

  it("prueft, ob das Backend wirklich antwortet", () => {
    const backend = service("backend");
    assert.match(backend, /healthcheck:/);
    assert.ok(backend.includes("http://127.0.0.1:4000/api/health"));
    // Der erste Start legt ggf. das Datenbankschema an
    assert.match(backend, /start_period: \d+s/);
  });
});
