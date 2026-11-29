import { describe, it, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { startCameraPolling } from "../../src/lib/cameraPolling.js";

const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function run(answers: ("bild" | "fehler")[], hidden: () => boolean = () => false) {
  const events: string[] = [];
  let calls = 0;
  const stop = startCameraPolling({
    fetchFrame: () => {
      const answer = answers[calls] ?? "bild";
      calls += 1;
      return answer === "bild" ? Promise.resolve(`bild ${calls}`) : Promise.reject(new Error(`fehler ${calls}`));
    },
    onFrame: (frame) => events.push(frame),
    onError: (message) => events.push(message),
    isHidden: hidden
  });
  return { events, stop, calls: () => calls };
}

describe("Kamerabild nachladen", () => {
  afterEach(() => mock.timers.reset());

  it("laedt nach jedem Bild nach zwei Sekunden das naechste und hoert beim Stoppen auf", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const polling = run([]);
    await settle();
    mock.timers.tick(1999);
    assert.equal(polling.calls(), 1);
    mock.timers.tick(1);
    await settle();
    assert.deepEqual(polling.events, ["bild 1", "bild 2"]);
    polling.stop();
    mock.timers.tick(60_000);
    assert.equal(polling.calls(), 2);
  });

  it("meldet einen Fehler und versucht es erst nach zehn Sekunden erneut", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const polling = run(["fehler"]);
    await settle();
    assert.deepEqual(polling.events, ["fehler 1"]);
    mock.timers.tick(9999);
    assert.equal(polling.calls(), 1);
    mock.timers.tick(1);
    await settle();
    assert.deepEqual(polling.events, ["fehler 1", "bild 2"]);
    polling.stop();
  });

  it("laedt nichts, solange die Seite verdeckt ist", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    let hidden = true;
    const polling = run([], () => hidden);
    mock.timers.tick(10_000);
    await settle();
    assert.equal(polling.calls(), 0);
    hidden = false;
    mock.timers.tick(2000);
    await settle();
    assert.equal(polling.calls(), 1);
    polling.stop();
  });

  it("gibt nach dem Stoppen kein spaetes Bild mehr weiter", async () => {
    const polling = run([]);
    polling.stop();
    await settle();
    assert.deepEqual(polling.events, []);
  });
});
