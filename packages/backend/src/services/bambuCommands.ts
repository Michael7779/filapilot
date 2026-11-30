// Befehle an den Drucker. Bewusst nur das Kammerlicht: Bambu sperrt Steuerbefehle von Programmen Dritter im
// Cloud-Betrieb (Bewegung, Temperatur, Luefter, AMS), das Licht bleibt erlaubt. Aufbau wie in ha-bambulab.
export function requestTopic(serialNumber: string): string {
  return `device/${serialNumber}/request`;
}

export function chamberLightCommand(on: boolean) {
  return {
    system: {
      sequence_id: "0",
      command: "ledctrl",
      led_node: "chamber_light",
      led_mode: on ? "on" : "off",
      led_on_time: 500,
      led_off_time: 500,
      loop_times: 0,
      interval_time: 0
    }
  };
}

export type PrinterCommand = ReturnType<typeof chamberLightCommand>;
