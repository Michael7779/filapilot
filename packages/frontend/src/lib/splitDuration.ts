// Restzeit eines Drucks in volle Stunden und Minuten, auf die naechste Minute aufgerundet.
export function splitDuration(seconds: number): { hours: number; minutes: number } {
  const total = Math.max(0, Math.ceil(seconds / 60));
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}
