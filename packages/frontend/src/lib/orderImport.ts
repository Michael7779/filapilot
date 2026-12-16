import type { OrderImportPreview, WishlistChosenDelivery } from "@filapilot/shared";

// Was der Nutzer je Position der Bestellbestaetigung festlegt (Schluessel: laufende Nummer der Position)
export interface LineChoice {
  colorName: string;
  delivery: "" | WishlistChosenDelivery;
  // Fuer wen ein Rest ohne Wunsch als neuer Wunsch angelegt wird ("" = fuer den, der uebernimmt)
  forUserId: string;
}
export type ImportChoices = Record<number, LineChoice>;

// Wert eines Auswahlfeldes -> Lieferform ("" = noch nicht gewaehlt)
export function toDeliveryChoice(value: string): LineChoice["delivery"] {
  if (value === "SPOOL" || value === "REFILL") {
    return value;
  }
  return "";
}

// Ziel einer Zubehoer-Position: neuer Wunsch, weglassen oder die ID eines vorhandenen Wunsches
export const NEW_WISH = "new";
export const SKIP_LINE = "skip";
export interface AccessoryChoice {
  target: string;
  forUserId: string;
}
export type AccessoryChoices = Record<number, AccessoryChoice>;

function ownChoice(preview: OrderImportPreview, currentUserId: string | null): string {
  return preview.users.some((user) => user.id === currentUserId) ? (currentUserId ?? "") : "";
}

export function defaultAccessoryChoices(preview: OrderImportPreview, currentUserId: string | null): AccessoryChoices {
  const forUserId = ownChoice(preview, currentUserId);
  return Object.fromEntries(preview.accessoryLines.map((line) => [line.index, { target: line.suggestedItemId ?? NEW_WISH, forUserId }]));
}

const ORDER_NUMBER_PATTERN = /^[A-Za-z0-9._-]{4,40}$/;

// Vorbelegung aus der Vorschau; "fuer wen" ist zunaechst der angemeldete Nutzer (wenn er in der Liste steht)
export function defaultImportChoices(preview: OrderImportPreview, currentUserId: string | null): ImportChoices {
  const forUserId = ownChoice(preview, currentUserId);
  const choices: ImportChoices = {};
  for (const line of preview.lines) {
    choices[line.index] = { colorName: line.colorName ?? "", delivery: line.delivery ?? "", forUserId };
  }
  return choices;
}

export function isValidOrderNumber(value: string): boolean {
  return ORDER_NUMBER_PATTERN.test(value.trim());
}

// Filament-Positionen, die uebernommen werden: beim Nachholen (Bestellung schon uebernommen) keine
function filamentLines(preview: OrderImportPreview): OrderImportPreview["lines"] {
  return preview.alreadyImported ? [] : preview.lines;
}

function accessoryInputs(preview: OrderImportPreview, choices: AccessoryChoices): unknown[] {
  return preview.accessoryLines.flatMap((line) => {
    const choice = choices[line.index];
    if (!choice || choice.target === SKIP_LINE) {
      return [];
    }
    return [
      {
        itemId: choice.target === NEW_WISH ? null : choice.target,
        title: line.label,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        forUserId: choice.forUserId === "" ? null : choice.forUserId
      }
    ];
  });
}

// Uebernehmen geht erst, wenn jede Filament-Position Farbe und Lieferform hat, die Bestellnummer stimmt und es etwas Neues gibt:
// die Bestellung ist neu, oder nur das Zubehoer wird nachgeholt.
export function importReady(preview: OrderImportPreview, choices: ImportChoices, orderNumber: string, accessoryChoices: AccessoryChoices = {}): boolean {
  if ((preview.alreadyImported && preview.accessoriesImported) || !isValidOrderNumber(orderNumber)) {
    return false;
  }
  const lines = filamentLines(preview);
  if (lines.length + accessoryInputs(preview, accessoryChoices).length === 0) {
    return false;
  }
  return lines.every((line) => {
    const choice = choices[line.index];
    return choice !== undefined && choice.colorName.trim() !== "" && choice.delivery !== "";
  });
}

// Die Eingabe der Uebernahme-Route aus Vorschau, Auswahl und Bestellnummer
export function buildImportInput(preview: OrderImportPreview, choices: ImportChoices, orderNumber: string, accessoryChoices: AccessoryChoices = {}): unknown {
  const lines = filamentLines(preview).flatMap((line) => {
    const choice = choices[line.index];
    if (!choice || choice.delivery === "" || line.materialId === null) {
      return [];
    }
    return [
      {
        materialId: line.materialId,
        colorName: choice.colorName.trim(),
        quantity: line.quantity,
        delivery: choice.delivery,
        unitPriceCents: line.unitPriceCents,
        forUserId: choice.forUserId === "" ? null : choice.forUserId
      }
    ];
  });
  return {
    orderNumber: orderNumber.trim(),
    orderedAt: preview.orderedAt,
    shippingCents: preview.alreadyImported ? 0 : preview.shippingCents,
    discountCents: preview.alreadyImported ? 0 : preview.discountCents,
    lines,
    accessories: accessoryInputs(preview, accessoryChoices)
  };
}
