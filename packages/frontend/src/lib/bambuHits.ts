

// Liest eine gespeicherte Filamentliste: entweder das Feld "hits" oder direkt eine Liste (auch in "data" verpackt).
export function hitsFromJson(text: string): unknown[] | null {
  const parsed: unknown = JSON.parse(text);
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (typeof parsed === "object" && parsed !== null) {
    const record = parsed as Record<string, unknown>;
    const inner = typeof record.data === "object" && record.data !== null ? (record.data as Record<string, unknown>) : record;
    return Array.isArray(inner.hits) ? inner.hits : null;
  }
  return null;
}
