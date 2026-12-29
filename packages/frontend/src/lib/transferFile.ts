import { transferBundleSchema, type TransferBundle } from "@filapilot/shared";
import { z } from "zod";
import { saveTextFile } from "./download.js";

// Die Umzugsdatei: das Paket des Servers, dazu die Fotos (der Browser holt sie beim Absender und laedt sie beim Empfaenger hoch).

const PHOTO_TYPES = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const fileSchema = z.object({ bundle: transferBundleSchema, photos: z.record(z.string().uuid(), z.string().regex(PHOTO_TYPES)) });
export type TransferFile = z.infer<typeof fileSchema>;

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("Foto konnte nicht gelesen werden"));
    reader.readAsDataURL(blob);
  });
}

async function fetchPhoto(spoolId: string): Promise<string | null> {
  const response = await fetchPatiently(`/api/spools/${spoolId}/photo`, {});
  if (!response.ok) {
    return null;
  }
  const url = await asDataUrl(await response.blob());
  return PHOTO_TYPES.test(url) ? url : null;
}

// Bei vielen Fotos bremst der Server: warten und noch einmal versuchen
async function fetchPatiently(url: string, init: RequestInit, attempts = 4): Promise<Response> {
  const response = await fetch(url, { ...init, credentials: "include" });
  if (response.status !== 429 || attempts <= 1) {
    return response;
  }
  const seconds = Number(response.headers.get("Retry-After")) || 20;
  await new Promise((resolve) => setTimeout(resolve, Math.min(seconds, 70) * 1000));
  return fetchPatiently(url, init, attempts - 1);
}

export async function saveTransferFile(bundle: TransferBundle, onProgress: (done: number, total: number) => void): Promise<void> {
  const withPhoto = bundle.spools.filter((spool) => spool.hasPhoto);
  const photos: Record<string, string> = {};
  for (const [index, spool] of withPhoto.entries()) {
    onProgress(index, withPhoto.length);
    const photo = await fetchPhoto(spool.id);
    if (photo) {
      photos[spool.id] = photo;
    }
  }
  const day = bundle.createdAt.slice(0, 10);
  saveTextFile(`filapilot-umzug-${day}.json`, JSON.stringify({ bundle, photos }), "application/json");
}

export async function readTransferFile(file: File): Promise<TransferFile> {
  // saveTextFile stellt eine Byte-Reihenfolge-Marke voran
  const text = (await file.text()).replace(/^\uFEFF/, "");
  return fileSchema.parse(JSON.parse(text) as unknown);
}

function toBlob(dataUrl: string): Blob | null {
  const match = PHOTO_TYPES.exec(dataUrl);
  if (!match) {
    return null;
  }
  const [, type = "", data = ""] = match;
  return new Blob([Uint8Array.from(atob(data), (char) => char.charCodeAt(0))], { type });
}

// Liefert, wie viele Fotos nicht hochgeladen werden konnten
export async function uploadPhotos(photos: TransferFile["photos"], spoolIds: string[], onProgress: (done: number, total: number) => void): Promise<number> {
  let failed = 0;
  const wanted = spoolIds.filter((id) => photos[id] !== undefined);
  for (const [index, id] of wanted.entries()) {
    onProgress(index, wanted.length);
    const blob = toBlob(photos[id] ?? "");
    const response = blob ? await fetchPatiently(`/api/spools/${id}/photo`, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob }) : null;
    if (!response?.ok) {
      failed += 1;
    }
  }
  return failed;
}
