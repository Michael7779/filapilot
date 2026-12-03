import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseBambuReport } from "../../src/services/bambuConnector.js";
import { chamberLightCommand, requestTopic } from "../../src/services/bambuCommands.js";

const telemetry = (print: Record<string, unknown>) => parseBambuReport("p", { print })?.telemetry;

describe("Messwerte des Druckers", () => {
  it("liest Temperaturen, Luefter (0-15 als Prozent in Zehnerschritten), Geschwindigkeit und Licht", () => {
    assert.deepEqual(
      telemetry({
        nozzle_temper: 202.3,
        nozzle_target_temper: 220,
        bed_temper: 17.6,
        bed_target_temper: 0,
        cooling_fan_speed: "15",
        big_fan1_speed: "7",
        big_fan2_speed: 0,
        spd_lvl: 2,
        spd_mag: 100,
        lights_report: [{ node: "work_light", mode: "flashing" }, { node: "chamber_light", mode: "on" }]
      }),
      {
        nozzleC: 202,
        nozzleTargetC: 220,
        bedC: 18,
        bedTargetC: 0,
        fans: { part: 100, aux: 40, chamber: 0 },
        speedLevel: 2,
        speedPercent: 100,
        lightOn: true
      }
    );
  });

  it("rechnet die Luefterstufen wie Bambu Studio um (abgerundet)", () => {
    const percent = (step: number) => telemetry({ big_fan1_speed: String(step) })?.fans.aux;
    assert.deepEqual([0, 1, 2, 9, 11, 14, 15].map(percent), [0, 0, 10, 60, 70, 90, 100]);
  });

  it("nimmt fuer alle Luefter fan_gear, wenn der Drucker es meldet (ein Byte je Luefter, auf Zehner gerundet wie Bambu Studio)", () => {
    // Bauteil 255, Aux 179, Gehaeuse 150. Die groben Stufen daneben wuerden beim Gehaeuse nur 50 % ergeben (Bambu Studio: 60 %).
    const gear = 255 + 179 * 256 + 150 * 65_536;
    const coarse = { cooling_fan_speed: "15", big_fan1_speed: "10", big_fan2_speed: "8" };
    assert.deepEqual(telemetry({ ...coarse, fan_gear: gear })?.fans, { part: 100, aux: 70, chamber: 60 });
    assert.deepEqual(telemetry({ ...coarse, fan_gear: 0 })?.fans, { part: 0, aux: 0, chamber: 0 });
  });

  it("rundet jedes Byte aus fan_gear kaufmaennisch auf Zehnerschritte, fuer Bauteil, Aux und Gehaeuse gleich", () => {
    const bytes = [0, 12, 13, 127, 128, 140, 141, 242, 243, 255];
    const expected = [0, 0, 10, 50, 50, 50, 60, 90, 100, 100];
    for (const [fan, factor] of [["part", 1], ["aux", 256], ["chamber", 65_536]] as const) {
      assert.deepEqual(bytes.map((byte) => telemetry({ fan_gear: byte * factor })?.fans[fan]), expected, fan);
    }
  });

  it("faellt ohne brauchbares fan_gear auf die Stufen 0-15 zurueck", () => {
    for (const gear of [undefined, "abc", -1, 1.5, 2 ** 32]) {
      assert.deepEqual(
        telemetry({ fan_gear: gear, cooling_fan_speed: "15", big_fan1_speed: "11", big_fan2_speed: "8" })?.fans,
        { part: 100, aux: 70, chamber: 50 },
        String(gear)
      );
    }
  });

  it("liest die Schicht und laesst Unplausibles weg", () => {
    const layers = (print: Record<string, unknown>) => parseBambuReport("p", { print })?.layers;
    assert.deepEqual(layers({ layer_num: 8, total_layer_num: 35 }), { current: 8, total: 35 });
    assert.deepEqual(layers({ layer_num: "0", total_layer_num: "35" }), { current: 0, total: 35 });
    for (const print of [{}, { layer_num: 8 }, { layer_num: 0, total_layer_num: 0 }, { layer_num: 36, total_layer_num: 35 }, { layer_num: -1, total_layer_num: 35 }, { layer_num: 1.5, total_layer_num: 35 }]) {
      assert.equal(layers(print), null, JSON.stringify(print));
    }
  });

  it("laesst Fehlendes und Unsinniges weg, statt zu raten", () => {
    const empty = { nozzleC: null, nozzleTargetC: null, bedC: null, bedTargetC: null, fans: { part: null, aux: null, chamber: null }, speedLevel: null, speedPercent: null, lightOn: null };
    assert.deepEqual(telemetry({}), empty);
    assert.deepEqual(
      telemetry({ nozzle_temper: "heiss", bed_temper: 9999, cooling_fan_speed: "99", big_fan1_speed: "x", spd_lvl: 9, spd_mag: -5, lights_report: "on" }),
      empty
    );
    assert.equal(telemetry({ lights_report: [{ node: "chamber_light", mode: "off" }] })?.lightOn, false);
    assert.equal(telemetry({ lights_report: [{ node: "work_light", mode: "on" }] })?.lightOn, null);
  });

  it("kennt nur den festen Befehl fuer das Kammerlicht und sein Thema", () => {
    assert.deepEqual(chamberLightCommand(true), {
      system: {
        sequence_id: "0",
        command: "ledctrl",
        led_node: "chamber_light",
        led_mode: "on",
        led_on_time: 500,
        led_off_time: 500,
        loop_times: 0,
        interval_time: 0
      }
    });
    assert.equal(chamberLightCommand(false).system.led_mode, "off");
    assert.equal(requestTopic("SER1"), "device/SER1/request");
  });
});
