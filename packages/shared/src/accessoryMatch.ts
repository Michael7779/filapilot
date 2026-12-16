// Vergleichsschluessel fuer Zubehoer-Namen: die Bestaetigung schreibt z.B. "Silicone Tubes" und "X1/P1 Series", der Wunsch
// (oft aus dem Shop-Link gebildet) "Silicone Tube" und "X1 P1 Series". Gross/klein, Zeichen und Mehrzahl-s zaehlen nicht.
export function accessoryKey(name: string): string {
  return name
    .toLowerCase()
    .split(/[^a-z0-9äöüß]+/)
    .filter((word) => word !== "")
    .map((word) => (word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word))
    .join(" ");
}
