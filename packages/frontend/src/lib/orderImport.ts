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

const ORDER_NUMBER_PATTERN = /^[A-Za-z0-9._-]{4,40}$/;

// Vorbelegung aus der Vorschau; "fuer wen" ist zunaechst der angemeldete Nutzer (wenn er in der Liste steht)
export function defaultImportChoices(preview: OrderImportPreview, currentUserId: string | null): ImportChoices {
  const forUserId = preview.users.some((user) => user.id === currentUserId) ? (currentUserId ?? "") : "";
  const choices: ImportChoices = {};
  for (const line of preview.lines) {
    choices[line.index] = { colorName: line.colorName ?? "", delivery: line.delivery ?? "", forUserId };
  }
  return choices;
}

export function isValidOrderNumber(value: string): boolean {
  return ORDER_NUMBER_PATTERN.test(value.trim());
}

// Uebernehmen geht erst, wenn jede Position Farbe und Lieferform hat, die Bestellnummer stimmt und die Bestellung neu ist.
export function importReady(preview: OrderImportPreview, choices: ImportChoices, orderNumber: string): boolean {
  if (preview.lines.length === 0 || preview.alreadyImported || !isValidOrderNumber(orderNumber)) {
    return false;
  }
  return preview.lines.every((line) => {
    const choice = choices[line.index];
    return choice !== undefined && choice.colorName.trim() !== "" && choice.delivery !== "";
  });
}

// Die Eingabe der Uebernahme-Route aus Vorschau, Auswahl und Bestellnummer
export function buildImportInput(preview: OrderImportPreview, choices: ImportChoices, orderNumber: string): unknown {
  const lines = preview.lines.flatMap((line) => {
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
    shippingCents: preview.shippingCents,
    discountCents: preview.discountCents,
    lines
  };
}
