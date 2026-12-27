export interface PrinterMenuItem {
  key: "cameraSettings" | "hideCamera" | "changeConnection" | "share" | "move";
  labelKey: string;
  onSelect: () => void;
}

export interface PrinterMenuOptions {
  hasCamera: boolean;
  cameraHidden: boolean;
  onHideCamera: () => void;
  // Die folgenden sind nur gesetzt, wenn der Nutzer das darf
  onCameraSettings?: (() => void) | undefined;
  onChangeConnection?: (() => void) | undefined;
  onShare?: (() => void) | undefined;
  onMove?: (() => void) | undefined;
}

// Die selteneren Aktionen einer Drucker-Karte. Eine noch nicht eingerichtete Kamera hat ihren Knopf an der Stelle des Bildes.
export function printerMenuItems(options: PrinterMenuOptions): PrinterMenuItem[] {
  const entries: [PrinterMenuItem["key"], string, (() => void) | undefined][] = [
    ["cameraSettings", "printers.camera.settings", options.hasCamera ? options.onCameraSettings : undefined],
    ["hideCamera", "printers.camera.hide", options.hasCamera && !options.cameraHidden ? options.onHideCamera : undefined],
    ["changeConnection", "printers.changeConnection", options.onChangeConnection],
    ["share", "printers.share", options.onShare],
    ["move", "printers.move", options.onMove]
  ];
  return entries.flatMap(([key, labelKey, onSelect]) => (onSelect ? [{ key, labelKey, onSelect }] : []));
}
