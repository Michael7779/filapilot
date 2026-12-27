// Abgleich und Import pruefen erst, ob es eine Cloud-Spule schon gibt, und legen dann an. Liefen zwei davon gleichzeitig
// (automatischer Abgleich und Knopfdruck, oder zwei Lager am selben Bambu-Konto), saehen beide "noch nicht da" und legten
// dieselbe Spule zweimal an. Deshalb laufen diese Schritte nacheinander (es gibt nur einen Backend-Prozess).
let previous: Promise<unknown> = Promise.resolve();

export function oneSpoolLinkAtATime<T>(run: () => Promise<T>): Promise<T> {
  const next = previous.then(run);
  previous = next.catch(() => undefined);
  return next;
}
