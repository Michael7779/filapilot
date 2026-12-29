import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { startCameraPolling } from "../lib/cameraPolling.js";
import { apiPath } from "../lib/apiPath.js";

const errorBodySchema = z.object({ error: z.object({ message: z.string() }) });

async function fetchFrame(printerId: string, fallback: string): Promise<Blob> {
  const path = apiPath(`/printers/${printerId}/camera/frame`);
  const response = await fetch(`/api${path}`, { credentials: "include", cache: "no-store" });
  if (response.ok) {
    return response.blob();
  }
  // Ohne lesbare Antwort (z.B. Proxy-Fehlerseite) gilt der allgemeine Text.
  const body = errorBodySchema.safeParse(await response.json().catch(() => null));
  throw new Error(body.success ? body.data.error.message : fallback);
}

// Das laufend nachgeladene Kamerabild eines Druckers.
export function CameraImage({ printerId, name }: { printerId: string; name: string }): React.JSX.Element {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current: string | null = null;
    const stop = startCameraPolling<Blob>({
      fetchFrame: () => fetchFrame(printerId, t("printers.camera.failed")),
      onFrame: (frame) => {
        const next = URL.createObjectURL(frame);
        if (current) {
          URL.revokeObjectURL(current);
        }
        current = next;
        setUrl(next);
        setError(null);
      },
      onError: (message) => {
        setError(message);
        setUrl(null);
      },
      isHidden: () => document.hidden
    });
    return () => {
      stop();
      if (current) {
        URL.revokeObjectURL(current);
      }
    };
  }, [printerId, t]);

  return (
    <div className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-lg bg-[var(--color-bg)]">
      {url ? (
        <img src={url} alt={t("printers.camera.alt", { name })} className="h-full w-full object-contain" />
      ) : (
        <p className={`px-4 text-center text-xs ${error ? "text-[var(--color-danger)]" : "text-[var(--color-text-muted)]"}`}>
          {error ?? t("printers.camera.loading")}
        </p>
      )}
    </div>
  );
}
