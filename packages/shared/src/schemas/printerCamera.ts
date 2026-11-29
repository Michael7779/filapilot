import { z } from "zod";

// Adressen aus dem Heimnetz (10.x, 172.16-31.x, 192.168.x). Nur dorthin baut der Server eine Kameraverbindung auf.
export function isPrivateIpv4(value: string): boolean {
  if (!z.ipv4().safeParse(value).success) {
    return false;
  }
  const [first = 0, second = 0] = value.split(".").map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

// Kamera eines Druckers, der ueber die Bambu Cloud verbunden ist. Ohne accessCode bleibt der gespeicherte erhalten.
export const printerCameraInputSchema = z.object({
  ipAddress: z.string().refine(isPrivateIpv4, "Bitte eine IP-Adresse aus dem Heimnetz angeben (z.B. 192.168.178.50)."),
  accessCode: z.string().trim().min(1).max(32).regex(/^[\x21-\x7e]+$/, "Ungueltiger Access Code.").optional()
});
export type PrinterCameraInput = z.infer<typeof printerCameraInputSchema>;
