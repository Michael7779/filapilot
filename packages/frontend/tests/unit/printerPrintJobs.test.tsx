import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import type { PrinterLiveStatus, PrintJobWithNames } from "@filapilot/shared";
import "../../src/i18n/index.js";
import { CurrentPrintJob } from "../../src/components/CurrentPrintJob.js";
import { PrintGroupList } from "../../src/components/PrintGroupList.js";
import { groupPrintJobs } from "../../src/lib/groupPrintJobs.js";
import { splitDuration } from "../../src/lib/splitDuration.js";

function status(over: Partial<PrinterLiveStatus> = {}): PrinterLiveStatus {
  return {
    printerId: "p",
    connected: true,
    printing: true,
    printState: "running",
    currentJobName: "Kiste",
    progressPercent: 42.4,
    remainingSeconds: 4980,
    amsSlots: [],
    ...over
  };
}

function job(over: Partial<PrintJobWithNames> = {}): PrintJobWithNames {
  return {
    id: "1",
    printerId: "p",
    spoolId: "s",
    name: "Kiste",
    filamentUsedG: 100,
    costCents: 200,
    succeeded: true,
    startedAt: new Date("2026-11-28T18:00:00Z"),
    finishedAt: new Date("2026-11-28T19:00:00Z"),
    printerName: "P1S",
    spoolLabel: "PLA Basic Weiß",
    inventoryName: null,
    ...over
  };
}

const NOW = new Date(2026, 10, 29, 12, 0);
const current = (value: PrinterLiveStatus | undefined): string => renderToStaticMarkup(<CurrentPrintJob status={value} now={NOW} />);

describe("Laufender Druck auf der Drucker-Seite", () => {
  it("zerlegt die Restzeit in Stunden und Minuten (aufgerundet auf volle Minuten)", () => {
    assert.deepEqual(splitDuration(4980), { hours: 1, minutes: 23 });
    assert.deepEqual(splitDuration(59), { hours: 0, minutes: 1 });
    assert.deepEqual(splitDuration(3600), { hours: 1, minutes: 0 });
  });

  it("zeigt Name, Fortschritt, Restzeit und das voraussichtliche Ende", () => {
    const html = current(status());
    assert.match(html, /Kiste/);
    assert.match(html, /42 %/);
    assert.match(html, /noch 1 h 23 min/);
    assert.match(html, /13:23/);
    assert.doesNotMatch(html, /Pausiert/);
  });

  it("zeigt die Schicht, wenn der Drucker sie meldet, auch ohne Restzeit", () => {
    assert.match(current(status({ layers: { current: 8, total: 35 } })), />Schicht 8 von 35</);
    assert.match(current(status({ layers: { current: 8, total: 35 }, remainingSeconds: null })), />Schicht 8 von 35</);
    assert.doesNotMatch(current(status({ layers: null })), /Schicht/);
    assert.doesNotMatch(current(status()), /Schicht/);
  });

  it("zeigt einen pausierten Druck als pausiert und ohne voraussichtliches Ende", () => {
    const html = current(status({ printing: false, printState: "paused" }));
    assert.match(html, /Pausiert/);
    assert.match(html, /noch 1 h 23 min/);
    assert.doesNotMatch(html, /13:23/);
  });

  it("laesst unbekannte Angaben weg und nimmt ohne Namen einen allgemeinen Text", () => {
    const html = current(status({ currentJobName: "", progressPercent: null, remainingSeconds: null }));
    assert.match(html, /Druckt/);
    assert.doesNotMatch(html, /noch|%<\/span>/);
  });

  it("zeigt ohne laufenden Druck nichts", () => {
    assert.equal(current(undefined), "");
    assert.equal(current(status({ printing: false, printState: "finished" })), "");
    assert.equal(current(status({ connected: false })), "");
  });
});

describe("Letzte Drucke je Drucker", () => {
  it("fasst die Eintraege eines mehrfarbigen Drucks zusammen und summiert Gramm und Kosten", () => {
    const groups = groupPrintJobs([
      job(),
      job({ id: "2", spoolId: "s2", spoolLabel: "PLA Basic Rot", filamentUsedG: 20, costCents: 40 }),
      job({ id: "3", name: "Halter", startedAt: new Date("2026-11-27T10:00:00Z"), finishedAt: new Date("2026-11-27T11:00:00Z"), costCents: null })
    ]);
    assert.deepEqual(
      groups.map((group) => [group.name, group.filamentUsedG, group.costCents, group.spoolLabels]),
      [
        ["Kiste", 120, 240, ["PLA Basic Weiß", "PLA Basic Rot"]],
        ["Halter", 100, null, ["PLA Basic Weiß"]]
      ]
    );
  });

  it("nennt keine halben Kosten, wenn bei einer Spule der Preis fehlt, und trennt gleichnamige Drucke", () => {
    const groups = groupPrintJobs([
      job(),
      job({ id: "2", costCents: null }),
      job({ id: "3", startedAt: new Date("2026-11-20T10:00:00Z") })
    ]);
    assert.deepEqual(
      groups.map((group) => [group.costCents, group.spoolLabels.length]),
      [
        [null, 1],
        [200, 1]
      ]
    );
  });

  it("zeigt Name, Spulen, Gramm, Kosten und Fehlschlaege; ohne Eintraege einen Hinweis", () => {
    const html = renderToStaticMarkup(<PrintGroupList groups={groupPrintJobs([job({ succeeded: false })])} />);
    assert.match(html, /Kiste/);
    assert.match(html, /PLA Basic Weiß/);
    assert.match(html, /100 g/);
    assert.match(html, /2,00/);
    assert.match(html, /Fehlgeschlagen/i);
    assert.match(renderToStaticMarkup(<PrintGroupList groups={[]} />), /Noch keine erfassten Drucke/);
  });
});
