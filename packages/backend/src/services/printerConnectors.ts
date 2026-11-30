import { connectToBambuPrinter } from "./bambuLocalConnector.js";
import { connectToBambuCloud } from "./bambuCloudConnector.js";
import { requestTopic, type PrinterCommand } from "./bambuCommands.js";

// Das Wenige, was von einem MQTT-Client gebraucht wird - so lassen sich beide Verbindungsarten in Tests nachbauen.
export interface PrinterClient {
  publish(topic: string, message: string): unknown;
  end(force?: boolean): unknown;
}

interface PrinterConnectors {
  local: (...args: Parameters<typeof connectToBambuPrinter>) => PrinterClient;
  cloud: (...args: Parameters<typeof connectToBambuCloud>) => PrinterClient;
}

const realConnectors: PrinterConnectors = { local: connectToBambuPrinter, cloud: connectToBambuCloud };
let current = realConnectors;

export const printerConnectors = (): PrinterConnectors => current;

export function setPrinterConnectorsForTests(fake: PrinterConnectors | null): void {
  current = fake ?? realConnectors;
}

export function publishCommand(client: PrinterClient, serialNumber: string, command: PrinterCommand): void {
  client.publish(requestTopic(serialNumber), JSON.stringify(command));
}
