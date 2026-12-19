import { useState } from "react";

export const CAMERA_SIZES = ["small", "normal", "large"] as const;
export type CameraSize = (typeof CAMERA_SIZES)[number];

export interface CameraView {
  hidden: boolean;
  size: CameraSize;
  toggleHidden: () => void;
  setSize: (size: CameraSize) => void;
}

export function toCameraSize(value: string | null): CameraSize {
  return CAMERA_SIZES.find((size) => size === value) ?? "normal";
}

// Der Browser merkt sich Ausblenden und Bildgroesse je Drucker; ohne Speicher (privater Modus) gelten die Vorgaben.
function read(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.warn("Einstellung der Kamera konnte nicht gemerkt werden", error);
  }
}

export function useCameraView(printerId: string): CameraView {
  const hiddenKey = `filapilot.camera.hidden.${printerId}`;
  const sizeKey = `filapilot.camera.size.${printerId}`;
  const [hidden, setHidden] = useState(() => read(hiddenKey) === "1");
  const [size, setStoredSize] = useState(() => toCameraSize(read(sizeKey)));

  return {
    hidden,
    size,
    toggleHidden: () => {
      write(hiddenKey, hidden ? "0" : "1");
      setHidden(!hidden);
    },
    setSize: (next) => {
      write(sizeKey, next);
      setStoredSize(next);
    }
  };
}
