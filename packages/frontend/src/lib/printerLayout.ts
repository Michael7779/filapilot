import type { CameraSize } from "../hooks/useCameraView.js";

// Raster der Drucker-Seite: ein Drucker bekommt am Desktop die ganze Breite, ab zwei stehen die Karten nebeneinander.
export function printerGridClass(count: number): string {
  if (count === 1) {
    return "sm:grid-cols-2 lg:grid-cols-1";
  }
  return count === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3";
}

const COLUMNS_WITH_IMAGE: Record<CameraSize, string> = {
  small: "@4xl:grid-cols-[2fr_3fr]",
  normal: "@4xl:grid-cols-[3fr_2fr]",
  large: "@4xl:grid-cols-[7fr_3fr]"
};

// Ab rund 900 px Kartenbreite stehen Kamera und Druck links, alles andere rechts. Darunter bleibt es eine Spalte.
export function cardColumnsClass(size: CameraSize, hasImage: boolean): string {
  return `@4xl:grid @4xl:items-start @4xl:gap-5 ${hasImage ? COLUMNS_WITH_IMAGE[size] : "@4xl:grid-cols-2"}`;
}
