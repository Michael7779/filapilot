// Baut eine ERFUNDENE Bestellbestaetigung im Aufbau der echten Mail des Bambu-Lab-Shops (mehrteilig, HTML als quoted-printable,
// Betreff als kodiertes Wort). Alle Personen- und Adressdaten sind frei erfunden; die echte Mail gehoert nicht ins Repository.

export const FAKE_PERSON = "Erika Mustermann";
export const FAKE_STREET = "Musterstrasse 99";
export const FAKE_CITY = "Musterstadt 12345";
export const FAKE_ORDER_NUMBER = "EN000000000000000001";

export interface MailItem {
  title: string;
  quantity: number;
  variant?: string;
  // Bezahlter Zeilenbetrag und optional der durchgestrichene Normalpreis, wie im Shop ("11.50", "22.99")
  paid: string;
  original?: string;
  discountNote?: string;
  // Der Shop setzt ueber eine kostenlose Zugabe das Wort "Geschenk"
  gift?: boolean;
}

export function encodeQuotedPrintable(text: string): string {
  const out: string[] = [];
  for (const rawLine of text.split("\n")) {
    let line = "";
    for (const byte of new TextEncoder().encode(rawLine)) {
      const piece = byte === 0x3d || byte > 126 || (byte < 32 && byte !== 9) ? `=${byte.toString(16).toUpperCase().padStart(2, "0")}` : String.fromCharCode(byte);
      if (line.length + piece.length > 75) {
        out.push(`${line}=`);
        line = "";
      }
      line += piece;
    }
    out.push(line);
  }
  return out.join("\r\n");
}

function itemHtml(item: MailItem): string {
  const lines = [`<div style="font-weight:bold">${item.title} x ${item.quantity}</div>`];
  if (item.variant) {
    lines.push(`<div style="color:#666">${item.variant}</div>`);
  }
  if (item.discountNote) {
    lines.push(`<div> ${item.discountNote}</div>`);
  }
  const prices = [`<div>&euro;${item.paid} EUR</div>`.replace("&euro;", "€")];
  if (item.original) {
    prices.push(`<div style="text-decoration:line-through">€${item.original} EUR</div>`);
  }
  const giftLabel = item.gift ? "<p>Geschenk</p>" : "";
  return `${giftLabel}<table role="presentation"><tr><td><img src="https://example.com/p.png" width="60"></td><td> <div>${lines.join("")}</div></td><td align="right">${prices.join("")}</td></tr></table>`;
}

export interface MailOptions {
  items: MailItem[];
  subtotal: string;
  shipping?: string;
  discountLabel?: string;
  discount?: string;
  date?: string;
  subject?: string;
  withAddress?: boolean;
}

export function buildOrderMail(options: MailOptions): string {
  const html = `<!DOCTYPE html><html><head><style>.x{color:red}</style><title>Bestellung</title></head><body>
<table><tr><td><p>Bestellbestätigung</p></td></tr><tr><td><p>Hi ${FAKE_PERSON.split(" ")[0]},</p></td></tr></table>
<table><tr><td><p>Bestellübersicht</p></td></tr></table>
${options.items.map(itemHtml).join("\n")}
<table>
<tr><td>Zwischensumme</td><td>€${options.subtotal} EUR</td></tr>
<tr><td>Credit verwenden</td><td>-0.00</td></tr>
${options.discountLabel ? `<tr><td>${options.discountLabel}</td><td>-€${options.discount ?? "0.00"} EUR</td></tr>` : ""}
<tr><td>Versand 2 - 4 business days</td><td>€${options.shipping ?? "0.00"} EUR</td></tr>
<tr><td>Steuern</td><td>€1.00 EUR</td></tr>
<tr><td>Gesamtsumme</td><td>€${options.subtotal} EUR</td></tr>
</table>
${
  options.withAddress === false
    ? ""
    : `<table><tr><td><p>Versandinformationen</p></td></tr><tr><td><p>Lieferadresse</p></td></tr><tr><td>${FAKE_PERSON}<br>${FAKE_STREET}<br>${FAKE_CITY}<br>Germany</td></tr></table>`
}
<p>Sie erhalten diese E-Mail, da eine Aktualisierung Ihrer Bambu Lab-Bestellung vorgenommen wurde.</p>
</body></html>`;
  const subject = Buffer.from(options.subject ?? `Ihre Bestellung ${FAKE_ORDER_NUMBER} wurde bestätigt.`, "utf8").toString("base64");
  return [
    "From: Bambu Lab EU <noreply@example.com>",
    `To: ${FAKE_PERSON} <erika@example.com>`,
    `Subject: =?UTF-8?B?${subject}?=`,
    `Date: ${options.date ?? "Sat, 05 Dec 2026 15:20:00 +0100"}`,
    "MIME-Version: 1.0",
    'Content-Type: multipart/alternative; boundary="----=_Part_1_123"',
    "",
    "------=_Part_1_123",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    "Bitte HTML-Ansicht verwenden.",
    "------=_Part_1_123",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    encodeQuotedPrintable(html),
    "------=_Part_1_123--",
    ""
  ].join("\r\n");
}

// Die Positionen der echten Bestaetigung (nur Ware, keine Personendaten), mit "Filament Bulk Sale"-Abzug wie im Shop
export const STANDARD_ITEMS: MailItem[] = [
  { title: "PLA Matte", quantity: 1, variant: "Zitronengelb (11400) / Nachfüllung", paid: "11.50", original: "22.99", discountNote: "Filament Bulk Sale -€11.50 EUR" },
  { title: "PLA Basic", quantity: 2, variant: "Jade-Weiß (10100) / Nachfüllung / 1 kg", paid: "22.99", original: "45.98", discountNote: "Filament Bulk Sale -€22.99 EUR" },
  { title: "ABS", quantity: 3, variant: "Filament mit Spule", paid: "38.99", original: "77.97", discountNote: "Filament Bulk Sale -€38.99 EUR" },
  { title: "ASA", quantity: 1, variant: "Schwarz (45101) / Filament mit Spule", paid: "24.99" },
  { title: "PETG Basic", quantity: 1, variant: "Yellow(30402) / Filament with spool / 1kg", paid: "13.00", original: "25.99", discountNote: "Filament Bulk Sale -€13.00 EUR" },
  { title: "20oz Stainless Steel Tumbler", quantity: 1, variant: "20oz Stainless Steel Tumbler - Blue to Silver - YC014 / Laser Engraving", paid: "13.89" }
];
