import fs from "node:fs/promises";
import path from "node:path";
import { APP_VERSION } from "./appVersion.js";

// Name wie in entrypoint.sh: daran erkennt der Container-Start, ob eine neue Version zum ersten Mal laeuft.
export const INSTALLED_VERSION_FILE = "installierte-version";

export async function writeInstalledVersion(logFilePath: string): Promise<void> {
  const folder = path.dirname(logFilePath);
  // Ordner und Dateiname kommen aus der Umgebung des Servers, nie aus einer Anfrage.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  await fs.mkdir(folder, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  await fs.writeFile(path.join(folder, INSTALLED_VERSION_FILE), APP_VERSION, "utf8");
}
