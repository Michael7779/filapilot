import type { PrinterLiveStatus } from "@filapilot/shared";

// Die Anleitung zum Verbinden braucht nur, wer noch keinen verbundenen Drucker sieht.
export function showSetupGuide(
  printers: readonly { id: string }[],
  statusByPrinter: Record<string, PrinterLiveStatus | undefined>
): boolean {
  return !printers.some((printer) => statusByPrinter[printer.id]?.connected);
}
