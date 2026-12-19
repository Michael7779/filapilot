# Wunschliste

## 1. Uebersicht
Instanzweite Liste (bewusst nicht pro Lager) fuer eine Sammelbestellung: jeder eingeloggte Nutzer sieht alle Eintraege,
wer sie hinzugefuegt hat und wann, und kann selbst welche hinzufuegen. Modell `WishlistItem` (Titel, Notiz, Menge,
Status offen/bestellt/erledigt, `addedByUserId`/`addedByName` als Momentaufnahme, `updatedByUserId`/`updatedByName`).
Oberflaeche: `pages/WishlistPage.tsx`, eigener Nav-Punkt "Wunschliste".

## 1.1 Offene Punkte
- OP-W1 ✅ (0.21.2): Kein automatisches Entfernen, aber `DELETE /api/wishlist/done` (siehe R5) entfernt alle
  erledigten Eintraege auf einmal - bewusst manuell ausgeloest statt automatisch/zeitgesteuert, damit nichts
  verschwindet, das jemand noch als Beleg braucht.
- OP-W2 ✅ (0.21.3): Ein Wunsch kann jetzt optional auf einen Hersteller/ein Material verweisen, siehe R6. Ein
  Verweis auf eine konkrete Spule (statt Katalog-Eintrag) gibt es weiterhin nicht - eine Spule ist etwas Konkretes
  im eigenen Bestand, ein Wunsch dagegen etwas, das man noch NICHT hat.

## 1.2 Anforderungen
- **R1**: Jeder eingeloggte Nutzer kann die Liste lesen und Eintraege anlegen (anonym 401); der Ersteller wird als
  `addedByName` gespeichert und gezeigt.
- **R2**: Titel/Notiz/Menge aendern oder loeschen darf nur der Ersteller oder ein Admin (403 sonst).
- **R3**: Den Status (offen/bestellt/erledigt) darf jeder aktive Nutzer setzen, auch bei fremden Eintraegen -
  bewusst so, damit alle an der Sammelbestellung mitwirken koennen; `updatedByName` haelt fest, wer zuletzt geaendert hat.
- **R4**: Eingaben werden validiert (leerer Titel 400, unbekannter Status 400).
- **R5**: Ab 0.21.2: `DELETE /api/wishlist/done` entfernt alle Eintraege mit Status "erledigt" auf einmal; darf
  jeder aktive Nutzer (wie das Setzen des Status), nicht nur die/der Ersteller:in der einzelnen Eintraege.
- **R6**: Ab 0.21.3: `manufacturerId`/`materialId` sind optionale Verweise auf die Stammdaten (Name als Momentaufnahme
  in der Antwort, `manufacturerName`/`materialName`); ein unbekannter Verweis wird abgelehnt (400). Der Verweis ist
  Inhalt wie Titel/Notiz/Menge - aendern darf nur Ersteller:in oder Admin. Loeschen des verwiesenen Herstellers/
  Materials setzt den Verweis nur zurueck (SetNull), loescht den Wunsch nicht.
  Test: `tests/security/wishlist.test.ts`

- **R7**: Ab 0.29.0: `colorName`/`colorHex` sind eine optionale Wunschfarbe (Name max. 60 Zeichen, Hex `#RRGGBB`; ungueltig
  400). Reiner Text statt Katalog-Verweis, weil es keine Farb-Tabelle gibt - die Vorschlaege kommen im Formular als
  Dropdown (alphabetisch, abhaengig von Hersteller+Material, wie "Neue Spule") aus `getColorPresets`. Die Farbe ist
  Inhalt wie Titel/Notiz/Menge - aendern darf nur Ersteller:in oder Admin (403 sonst). "Zur Wunschliste" an einer Spule
  uebernimmt deren Farbe. Test: `tests/security/wishlist.test.ts`

- **R8**: Ab 0.30.0: Die Menge wird in der Wunsch- und der Bestellliste immer angezeigt, auch bei 1 ("1x"). Reine
  Oberflaeche, manuell im Browser geprueft (Desktop und Handy-Breite).
- **R9**: Ab 0.30.0: `inOrder` (Standard `false`) markiert, ob ein Wunsch zur tatsaechlichen Bestellliste gehoert. Die
  Bestellliste ist keine eigene Tabelle, sondern diese Auswahl aus der Wunschliste (instanzweit). Wie der Status darf
  `inOrder` jeder aktive Nutzer setzen, auch bei fremden Eintraegen (`PATCH /api/wishlist/:id`, anonym 401, kein
  Boolean 400); es ist kein Inhalt - wer mit `inOrder` zugleich Titel/Menge/... eines fremden Wunsches schickt,
  bekommt 403. Test: `tests/security/wishlist.test.ts`
- **R10**: Ab 0.30.0: `PATCH /api/wishlist/bulk` setzt `status`, `inOrder` und (ab 0.31.0) `unitPriceCents` fuer bis zu 500
  Wuensche auf einmal (Body `{ ids, status?, inOrder?, unitPriceCents? }`, Antwort `{ updated }`). `SCOPE: user`: jeder aktive Nutzer, anonym 401. Das Schema
  ist strict - Inhaltsfelder (Titel, Menge, ...), leere/zu lange/ungueltige ID-Liste, fehlendes `status`/`inOrder` oder
  unbekannter Status ergeben 400, sonst liesse sich die Ersteller-Pruefung (R2) umgehen. Unbekannte IDs zaehlen nicht mit.
  Ein Audit-Eintrag je Aufruf (`WISHLIST`, EVENT). Test: `tests/security/wishlist.test.ts`
- **R11**: Ab 0.30.0: Suche und Filter (Status, Hersteller inkl. "ohne Hersteller", Material, hinzugefuegt von) laufen im
  Browser ueber `filterWishlistItems`: Suche ohne Gross-/Kleinschreibung ueber Titel, Notiz, Hersteller, Material, Farbe
  und Ersteller; mehrere Woerter muessen alle vorkommen. Gilt fuer beide Ansichten. Test: `tests/unit/wishlistOrder.test.ts`
- **R12**: Ab 0.30.0: Die Bestellliste zeigt die Wuensche aller Nutzer nach Hersteller gruppiert
  (`groupWishlistByManufacturer`: Gruppen alphabetisch, "ohne Hersteller" zuletzt; in der Gruppe nach Material, Farbe,
  Titel; Summen gesamt/ausgewaehlt). Auswahl per Checkbox, je Hersteller "Alle waehlen"/"Auswahl aufheben" und
  "Auswahl als bestellt/erledigt"; der Status ist derselbe wie in der Wunschliste, eine Aenderung gilt in beiden
  Ansichten. Test: `tests/unit/wishlistOrder.test.ts` (Gruppierung), Oberflaeche manuell im Browser geprueft.

- **R19**: Ab 0.56.0: `delivery` (`ANY` egal, `SPOOL` Filament mit Spule, `REFILL` Nachfuellung; Standard `ANY`) am Wunsch. Wie Status, Auswahl und
  Preis darf es jeder aktive Nutzer setzen, auch bei fremden Wuenschen (`PATCH /api/wishlist/:id`, Sammel-Route `PATCH /api/wishlist/bulk` mit
  `delivery` = nur `SPOOL`/`REFILL`) - es ist eine Entscheidung fuer die Bestellung, kein Inhalt; zusammen mit Inhalt (Titel, Menge, ...) bei einem
  fremden Wunsch 403. Anlegen mit Angabe oder ohne (dann `ANY`). Serverseitig erzwungen: Ein Wunsch auf `ANY` kommt nicht in die Bestellliste (400,
  auch in der Sammel-Route alles oder nichts; mit mitgeschickter Lieferform geht es), und ein Wunsch in der Bestellliste wird nicht zurueck auf `ANY`
  gestellt (400). Geprueft wird nur der WECHSEL: Altbestand (in der Bestellliste, auf `ANY`) bleibt bearbeitbar. Unbekannte Werte 400, anonym 401.
  Test: `tests/security/wishlistDelivery.test.ts`, `tests/security/wishlist.test.ts`
- **R20**: Ab 0.56.0: Die Bestellliste fasst Wuensche nur bei gleicher Lieferform zu einer Position zusammen (`lineKey` enthaelt `delivery`). Die Position zeigt die
  Lieferform als Marke (bei `ANY` in der Bestellliste als Warnung "noch offen") und bietet sie zur Aenderung an; der Preisvorschlag nimmt bei `REFILL`
  den Richtpreis der Nachfuellung, sonst den mit Spule. Beim Aufnehmen von Wuenschen auf `ANY` fragt ein Dialog "Spule oder Nachfuellung?" (ESC/Abbrechen
  legt nichts an); die Antwort gilt nur fuer die Wuensche auf `ANY`. "Zur Wunschliste" an einer ungeoeffneten Spule uebernimmt `isRefill`, an einer
  angebrochenen bleibt es `ANY`. Test: `tests/unit/wishlistOrder.test.ts`, `packages/frontend/tests/unit/wishlistDelivery.test.tsx`
- **R21**: Ab 0.57.0: `GET /api/wishlist/stock-preview` (SCOPE: user) liefert die Wuensche der Bestellliste, aus denen noch keine Spulen angelegt wurden
  (`inOrder` und `stockedAt` leer), mit Hersteller, Material, Farbe, Lieferform, Einzelpreis und dem Wunsch-Namen. Ein Wunsch ist nicht anlegbar
  (`blockReason`), wenn Hersteller/Material/Farbe fehlen (`NO_CATALOG`), die Lieferform noch `ANY` ist (`NO_DELIVERY`) oder das Material nicht zum
  Hersteller passt (`MATERIAL_MISMATCH`). Lagerauswahl: nur Lager, in denen der Nutzer mindestens Bearbeiter ist; Vorschlag je Wunsch (ab 0.69.1):
  zuerst das Lager, das den Namen des Wuenschenden traegt, sonst eines, in dem er Besitzer ist (je weniger Mitbesitzer, desto eher seines), sonst eines,
  in dem er Bearbeiter ist; bei Gleichstand nach Lagername. Anonym 401.
  Test: `tests/security/wishlistStock.test.ts`, `tests/integration/wishlistStockSuggestion.test.ts`
- **R22**: Ab 0.57.0: `POST /api/wishlist/stock` (SCOPE: user) legt je Wunsch `quantity` ungeoeffnete Spulen im gewaehlten Lager an (1000 g, `isRefill` bei
  `REFILL`, Kaufdatum aus der Anfrage, Preis = Einzelpreis des Wunsches, sonst Referenzpreis des Materials je Lieferform, sonst keiner). Die Spulendaten
  kommen aus dem Wunsch in der Datenbank, vom Client kommen nur Wunsch-ID und Lager-ID. Der Nutzer braucht in JEDEM Ziel-Lager mindestens die Rolle
  Bearbeiter, sonst wird nichts angelegt: fremdes Lager 404, Betrachter 403. Ungueltige Eingaben (unbekannte Schluessel, doppelte Wunsch-ID, 0 oder mehr
  als 100 Eintraege, mehr als 200 Spulen insgesamt) 400. Anonym 401.
  Test: `tests/security/wishlistStock.test.ts`
- **R23**: Ab 0.57.0: Doppeltes Anlegen ist ausgeschlossen: Pro Wunsch wird `stockedAt` in einer Transaktion nur gesetzt, solange es leer ist (`updateMany`
  mit `stockedAt: null`); wer die Markierung nicht bekommt, legt nichts an und die Wuensche erscheinen als uebersprungen (`ALREADY_STOCKED`,
  `NOT_IN_ORDER`, `NOT_FOUND`). Scheitert das Anlegen, wird die Markierung wieder entfernt. Bei Erfolg wird der Wunsch auf "erledigt" gesetzt und ein
  Ereignis protokolliert. Test: `tests/security/wishlistStock.test.ts` (zweiter Aufruf, gleichzeitige Aufrufe)
- **R24**: Ab 0.57.0: In der Bestellliste oeffnet "Spulen im Bestand anlegen" ein Fenster (ESC schliesst) mit Vorschau, Lager-Auswahl je Wunsch (alphabetisch),
  Kaufdatum (heute vorbelegt) und Zusammenfassung; nicht anlegbare Wuensche zeigen den Grund. Angelegte Wuensche tragen die Marke "Im Bestand angelegt".
  Test: `packages/frontend/tests/unit/wishlistStock.test.tsx`

- **R25**: Ab 0.58.0: `GET /api/wishlist/availability` (SCOPE: user) liefert den Stand der Lieferbarkeit im Bambu-Lab-EU-Shop aus dem Speicher des Servers
  (je Produktseite: Zeitpunkt der Abfrage und Varianten mit Farbe, Lieferform, Preis in Cent, lieferbar ja/nein); beim Neustart des Servers ist er leer.
  Anonym 401. Test: `tests/security/wishlistAvailability.test.ts`
- **R26**: Ab 0.58.0: `POST /api/wishlist/availability/refresh` (SCOPE: user, Body leer, jede Angabe 400) liest die oeffentlichen Produktseiten
  (eu.store.bambulab.com/de/products/...) fuer die Materialien der nicht erledigten Wuensche. Die Adressen kommen nur aus der festen Liste in
  `bambuShop.ts` (geprueft, nie aus Eingaben); Weiterleitungen werden nicht verfolgt; ehrliche Kennung "FilaPilot (self-hosted)"; hoechstens eine Runde
  pro Minute und nie zwei gleichzeitig (eine zu frueh gestellte Anfrage fragt den Shop nicht ab, `started: false`); eine Seite nach der anderen mit
  einer Sekunde Pause; Antwort hoechstens 8 Mio. Zeichen, hoechstens 400 Varianten je Seite. Es wird nichts umgangen: liefert eine Seite keine
  Varianten (z.B. eine Pruefseite des Shops) oder einen Fehler, bleibt ihr alter Stand, und scheitern alle Seiten, antwortet die Route 502
  `UPSTREAM_ERROR` ohne Einzelheiten. Test: `tests/security/wishlistAvailability.test.ts`, `tests/unit/bambuShop.test.ts`
- **R27**: Ab 0.58.0: `wishlistAvailability` (shared) bestimmt je Wunsch IN_STOCK (lieferbar), SOLD_OUT (ausverkauft), NOT_LISTED (Farbe/Lieferform im Shop nicht
  gefunden) oder UNKNOWN (kein Bambu-Material mit bekannter Produktseite, keine Farbe oder noch nicht abgefragt). Verglichen wird die Farbe ohne Gross-/Kleinschreibung, Umlaute
  und Satzzeichen; bei Lieferform "egal" genuegt eine lieferbare Variante, sonst muss die Lieferform passen. Test: `tests/unit/bambuShop.test.ts`
- **R28**: Ab 0.58.0: Die Wunschliste zeigt je Wunsch die Marke (UNKNOWN bleibt unsichtbar) und oben eine Leiste mit Stand, "Jetzt pruefen" und
  "Alle lieferbaren in die Bestellliste": uebernommen werden nur lieferbare Wuensche mit festgelegter Lieferform, die weder in der Bestellliste noch erledigt noch
  im Bestand angelegt sind (Sammel-Route, serverseitig weiter geprueft); lieferbare Wuensche auf "egal" werden gezaehlt und nicht uebernommen.
  Test: `packages/frontend/tests/unit/wishlistAvailability.test.tsx`
- **R29**: Ab 0.58.0: `POST /api/wishlist/order-import/preview` (SCOPE: user, Body `{ content }`, hoechstens 1,5 Mio. Zeichen, strict) liest eine Bestellbestaetigung (.eml)
  und liefert Bestellnummer, Datum, Versand, Rabatt, die Positionen und die Zuordnung zu Wuenschen; es wird nichts gespeichert. Gelesen werden NUR Betreff
  (Bestellnummer), Datum, Positionen (Name x Menge, Variante, bezahlter Zeilenbetrag) und die Summenzeilen Versand/Rabatt - Name und Adresse der Mail werden nie
  gelesen oder zurueckgegeben. Der Zeilenbetrag ist der bezahlte Betrag nach Rabatt; der Einzelpreis ist Betrag/Menge auf ganze Cent gerundet. Unbrauchbare
  Dateien 400. Ware, die nicht zu einem Material des Herstellers "Bambu Lab" gehoert (z.B. Zubehoer), steht unter "nicht uebernommen". Anonym 401.
  Test: `tests/unit/orderConfirmationParser.test.ts`, `tests/security/wishlistOrderImport.test.ts`
- **R30**: Ab 0.58.0: `POST /api/wishlist/order-import` (SCOPE: user, strict, hoechstens 100 Positionen, Menge 1..999, Preis 0..10.000 EUR, Lieferform SPOOL/REFILL) uebernimmt die
  Bestellung in einer Transaktion: Wuensche mit gleichem Material, gleicher Farbe und passender Lieferform (oder "egal") werden - zuerst die in der Bestellliste, dann
  die aeltesten, nur ganze Wuensche - der Position zugeordnet (Status "bestellt", in der Bestellliste, Lieferform und Einzelpreis aus der Bestaetigung, `orderRef`,
  `orderedAt`); den Rest legt der Server als neuen Wunsch fuer die gewaehlte Person an ("fuer wen", nur Konten mit Filament-Zugriff, sonst 400). Die Zuordnung
  berechnet der Server aus der Datenbank, der Client nennt nur Material, Farbe, Menge, Lieferform, Preis und "fuer wen". Erledigte oder schon im Bestand angelegte
  Wuensche und Wuensche einer anderen Bestellung werden nie zugeordnet (bedingte Aenderung, auch bei gleichzeitigen Aufrufen). Dieselbe Bestellnummer wird nur einmal
  uebernommen (409, unter einer Datenbank-Sperre). Versand und Rabatt werden zu den Nebenkosten des Herstellers addiert; die Uebernahme steht im Protokoll.
  Test: `tests/security/wishlistOrderImport.test.ts`
- **R31**: Ab 0.58.0: Die Wunschliste hat in der Bestellliste "Bestellbestaetigung hochladen" (Dialog, ESC schliesst): Datei waehlen, Vorschau mit Farbe/Lieferform je
  Position (nicht erkannte werden aus einer alphabetischen Liste gewaehlt), erfuellte Wuensche, "fuer wen" fuer den Rest; "Uebernehmen" erst, wenn alles gewaehlt, die Nummer
  gueltig und die Bestellung neu ist. Das Bestelldatum wird beim Anlegen von Spulen aus der Bestellliste als Kaufdatum vorgeschlagen (wenn es fuer alle gleich ist).
  Test: `packages/frontend/tests/unit/orderImport.test.tsx`, `packages/frontend/tests/unit/wishlistStock.test.tsx`

- **R32**: Ab 0.58.2: "Zur Wunschliste" an einer Spule nimmt als Farbe den Namen aus der Farbliste des Herstellers fuer dieses Material, wenn Name oder
  Farbwert genau passen (`catalogColorFor`, z.B. altes "Schwarz" -> "Anthrazit" bei PLA Matte); sonst bleibt die Farbe der Spule. Ein Wunsch, dessen Farbe der Hersteller
  bei diesem Material nicht anbietet (`isColorOfferedByCatalog`, nur wenn es eine eigene Farbliste gibt), zeigt einen Hinweis. Der Server nimmt weiterhin jeden Farbnamen an
  (benutzerdefinierte Farben bleiben moeglich). Test: `tests/unit/manufacturerColorCatalog.test.ts`, `packages/frontend/tests/unit/wishlistAvailability.test.tsx`
- **R33**: Ab 0.58.3 (in 0.58.2 noch als Formular oben auf der Seite, das ausserhalb des sichtbaren Bereichs lag): "Wunsch hinzufuegen" und "Bearbeiten" an einem Wunsch
  (Liste und Bestellliste) oeffnen einen Dialog (`role=dialog`, modal) mit Ueberschrift "Wunsch hinzufuegen" bzw. "Wunsch bearbeiten"; beim Bearbeiten sind die Felder
  mit dem Wunsch vorbelegt. ESC und "Abbrechen" schliessen ohne zu speichern, "Speichern"/"Hinzufuegen" speichert und schliesst.
  Der Knopf "Wunsch hinzufuegen" steht ab 0.58.5 in der Zeile der Reiter (auf dem Handy nur als Plus-Symbol mit `aria-label`), nicht auf dem Reiter "Abrechnung".
  Test: `packages/frontend/tests/unit/wishlistForm.test.tsx` (Dialog, Ueberschrift, Speichern/Abbrechen; ESC, Vorbelegung und Knopf-Anordnung nur im Browser pruefbar)

- **R34**: Ab 0.58.4: In der Farbauswahl des Wunsch-Dialogs bleibt eine gespeicherte Farbe, die der Hersteller bei diesem Material nicht anbietet
  (`isColorOfferedByCatalog`), als Eintrag "{Farbe} (gibt es hier nicht)" sichtbar, ist aber nicht waehlbar (`disabled`). Angebotene Farben bleiben waehlbar.
  Test: `packages/frontend/tests/unit/wishlistForm.test.tsx`

- **R35**: Ab 0.60.0: Die Marke der Lieferbarkeit ist ein Link in den Bambu-Shop (neuer Tab, `rel="noopener noreferrer"`): auf die Variante
  (`?id=<Nummer>`), wenn die Seite ihre Nummer nennt, sonst auf die Produktseite; ohne bekannte Bambu-Produktseite gibt es keinen Link. Keine neue Route:
  die Antwort von R25 traegt je Variante zusaetzlich `id` und `restockAt`. Die Nummer wird beim Lesen nur als Ziffernfolge (1-20 Stellen) uebernommen und beim
  Bauen der Adresse (`bambuShopVariantUrl`, shared) nochmals geprueft; die Adresse beginnt immer mit der festen Shop-Adresse (nie aus Nutzereingaben).
  Test: `tests/unit/bambuShop.test.ts`, `packages/frontend/tests/unit/wishlistAvailability.test.tsx`
- **R36**: Ab 0.60.0: Bei "ausverkauft" zeigt die Wunschzeile "Laut Shop wieder lieferbar: ca. {Datum}". Gelesen wird der Termin aus den Seitendaten des Shops
  (`"isSoldOut":true,"eta":"<13 Ziffern>"`, Millisekunden seit 1970) und ueber die Varianten-Nummer dem Angebot zugeordnet; auch ein mitten im Wert getrennter
  Datenblock wird gelesen. Bei mehreren passenden Varianten (Lieferform "egal") gilt der fruehste Termin in der Zukunft. Kein Termin wird gezeigt, wenn der Shop
  keinen nennt, er schon vorbei ist, die Variante lieferbar ist oder der Wert keine 13-stellige Zeitangabe ist. Es ist die Angabe des Shops ("Versand ca."),
  keine Zusage. Grenze: Der Shop nennt nicht fuer jede ausverkaufte Variante einen Termin (bei der Pruefung von PLA Matte: 3 von 5).
  Test: `tests/unit/bambuShop.test.ts`, `packages/frontend/tests/unit/wishlistAvailability.test.tsx`

- **R37**: Ab 0.60.1 (war Befund: der Wunsch-Dialog zeigte bei Bambu Lab zusaetzlich das allgemeine "PLA"): Die Materialauswahl im Wunsch-Dialog nutzt dieselbe Liste wie
  das Spulen-Formular (`availableMaterialsFor`, shared): hat der gewaehlte Hersteller eigene Materialien, nur diese, sonst die allgemeinen. Ein gespeichertes Material,
  das dazu nicht passt, bleibt als "{Material} (gibt es hier nicht)" sichtbar, ist aber nicht waehlbar (`disabled`). Beim Wechsel des Herstellers wird ein nicht passendes
  Material zurueckgesetzt (`materialAfterManufacturerChange`), ein passendes bleibt. Test: `packages/frontend/tests/unit/wishlistForm.test.tsx`

- **R38**: Ab 0.60.2 (war Befund seit 0.60.0: Seiten mit reduzierten Artikeln lieferten 0 Varianten, z.B. TPU for AMS): Das Angebot einer Variante wird bis zur ersten
  Klammer gelesen; folgt hinter der Verfuegbarkeit ein eigener Block mit dem durchgestrichenen Preis (`priceSpecification`), gilt der erste Preis (der aktuelle), nicht der
  durchgestrichene. Test: `tests/unit/bambuShop.test.ts` (reduzierte Artikel); zusaetzlich gegen die echten Seiten von PLA Matte, PLA Basic, PLA Pure und TPU for AMS geprueft.

## 1.1.2 Zubehoer und Ersatzteile (ab 0.62.0)

Threat-Model: Anonyme kommen nicht an die Routen; ein eingeloggter Nutzer koennte einen gefaehrlichen Link speichern, den
andere anklicken, oder an fremden Wuenschen Art oder Link aendern. Serverseitig erzwungen: Link nur https ohne Zugangsdaten,
Art und Link sind Inhalt (nur Ersteller oder Admin), Zubehoer hat weder Material noch Farbe noch Lieferform, aus Zubehoer
entsteht keine Spule. Der Link wird nur gespeichert und angezeigt, nie vom Server abgerufen.

- **R39**: ✅ Ein Wunsch hat eine Art `kind` (`FILAMENT`, Standard, oder `ACCESSORY`); Zubehoer kann zusaetzlich einen `shopUrl`
  tragen (https, ohne Zugangsdaten, hoechstens 500 Zeichen, sonst 400). Zubehoer mit Material, Farbe oder Lieferform und
  Filament mit Shop-Link werden abgewiesen (400), beim Anlegen wie beim Aendern (geprueft wird der Stand nach der Aenderung).
  Art und Link aendert nur Ersteller oder Admin (403), anonym 401. Test: `tests/security/wishlistAccessory.test.ts`
- **R40**: ✅ Zubehoer kommt ohne Lieferform in die Bestellliste (einzeln und Sammel-Route); eine Lieferform laesst sich ihm nicht
  geben (400, Sammel-Route alles oder nichts). Wird Zubehoer in der Bestellliste zu Filament, muss die Lieferform mitkommen.
  In der Bestellliste gibt es fuer Zubehoer keine Lieferform-Auswahl, "Preis je Stueck" und eigene Positionen getrennt von
  Filament. Es zaehlt in der Abrechnung mit. Test: `tests/security/wishlistAccessory.test.ts`,
  `tests/unit/wishlistAccessory.test.ts`, `packages/frontend/tests/unit/wishlistAccessory.test.tsx`
- **R41**: ✅ Aus Zubehoer entstehen keine Spulen: nicht in der Vorschau "Spulen im Bestand anlegen" und auch nicht bei direktem
  Aufruf. Test: `tests/security/wishlistAccessory.test.ts`
- **R42**: ✅ Der Dialog fragt zuerst die Art ab. Bei Zubehoer gibt es Hersteller, Shop-Link, Titel, Menge und Notiz; aus dem Link
  entsteht ohne Abruf ein Titelvorschlag (`titleFromShopUrl`), der einen selbst geschriebenen Titel nicht ueberschreibt. Die
  Listen zeigen die Marke "Zubehoer" und den Link (neuer Tab, `rel="noopener noreferrer"`, nur https).
  Test: `tests/unit/wishlistAccessory.test.ts`, `packages/frontend/tests/unit/wishlistAccessory.test.tsx`; Dialog, Titelvorschlag
  und Bestellliste zusaetzlich im Browser geprueft.

- **R43**: ✅ Ab 0.63.0: "Jetzt pruefen" (`POST /api/wishlist/availability/refresh`, keine Aenderung an Body und Schutz) liest zusaetzlich die
  Produktseiten der Links offener Zubehoer-Wuensche. Abgefragt wird nur, was `bambuShopHandleFromUrl` als Seite unter
  `https://eu.store.bambulab.com/[sprache/]products/<name>` erkennt (anderer Rechner, http, `@`-Tricks, andere Pfade: nicht); die Adresse der Seite wird
  aus dem Namen neu gebaut, der Link des Nutzers wird nie selbst aufgerufen. Erledigte Wuensche und Wuensche ohne Link zaehlen nicht, eine Seite wird nur einmal
  gelesen, hoechstens 60 Seiten je Runde (Filament zuerst). Test: `tests/security/wishlistAvailability.test.ts`, `tests/unit/bambuShopAccessory.test.ts`
- **R44**: ✅ Ab 0.63.0: Zubehoer zeigt Lieferbarkeit, Shop-Preis (Cent aus dem Angebot der Variante) und bei ausverkauft den Termin der Wiederverfuegbarkeit
  (`accessoryShopInfo`, shared). Die Variante steht im Link (`?id=`); hat die Seite nur eine, gilt diese. Mehrere Varianten ohne Nummer im Link werden nicht
  geraten (Hinweis "Mehrere Varianten ..."), eine Nummer, die es auf der Seite nicht gibt, ist "nicht gefunden". Lieferbares Zubehoer geht bei "Alle lieferbaren in
  die Bestellliste" ohne Rueckfrage mit; in der Bestellliste ist der Shop-Preis der Vorschlag fuer "Preis je Stueck". Test: `tests/unit/bambuShopAccessory.test.ts`,
  `packages/frontend/tests/unit/wishlistAccessory.test.tsx`; zusaetzlich gegen die gespeicherten echten Seiten von Aktivkohlefilter (6,99 EUR) und Silikonschlauch
  RC004 (6,21 EUR) geprueft.

- **R45**: ✅ Ab 0.64.0: Automatische Pruefung ohne Route (Zeitplan beim Start nach 2 Minuten, dann alle 15 Minuten, `shopWatchScheduler.ts`). Jede Produktseite eines
  offenen Wunsches wird mindestens einmal am Tag gelesen (nach 23 Stunden, damit sie nicht erst nach 24 Stunden und einem Durchlauf dran ist); nennt der Shop
  fuer eine passende ausverkaufte Variante einen erreichten Termin (nicht aelter als zwei Wochen), wird die Seite in den ersten 6 Stunden danach alle 15 Minuten gelesen
  (nach 13 Minuten), bis zum dritten Tag jede Stunde (nach 55 Minuten), spaeter alle 6 Stunden. Nach einem normalen Lesefehler (Netz, Zeitueberschreitung, Serverfehler)
  wird sie nach etwa einer halben Stunde wieder versucht (nach 25 Minuten); bremst der Shop ausdruecklich (429, 402, 403, 503), wird 3 Stunden gewartet. Hoechstens 60 Seiten je Durchlauf, eine Seite nach der anderen
  mit Pause. Test: `tests/unit/shopWatch.test.ts`, `tests/integration/shopWatch.test.ts`
- **R46**: ✅ Ab 0.64.0: Wird bei der Pruefung "ausverkauft" gesehen, merkt sich der Wunsch das (`restockWatch`). Wechselt er danach auf lieferbar, bekommt nur der
  Besitzer des Wunsches (`addedByUserId`) genau eine Mail (Titel, Shop-Link der Variante, Preis); nie fuer Wuensche, die nie ausverkauft waren, nie fuer
  erledigte/bestellte, nie wenn das Konto die Mail abgeschaltet hat oder nicht mehr existiert (die Beobachtung wird dann trotzdem beendet). Der Wunsch wird vor dem
  Versand beansprucht (nur ein Lauf gewinnt); scheitert der Versand, bleibt die Beobachtung. Aendert sich Art, Link, Hersteller, Material, Farbe oder Lieferform eines
  Wunsches, endet die Beobachtung. Eintrag im Aenderungsprotokoll unter "System". Test: `tests/integration/shopWatch.test.ts`
- **R47**: ✅ Ab 0.64.0: Eigene Einstellung `notifyWishlistRestock` (Standard an) in "Mein Konto": `PATCH /api/users/me/preferences`, nur das eigene Konto (fremde
  userId im Body wird ignoriert), nur Ja/Nein (sonst 400). Test: `tests/security/preferences.test.ts`, `packages/frontend/tests/unit/restockNotifySetting.test.tsx`

Grenzen: Zubehoer aus hochgeladenen Bestellbestaetigungen wird weiterhin nicht uebernommen (es steht dort unter "Nicht uebernommen"); Links auf andere Shops
werden gespeichert und angezeigt, aber nicht geprueft.

## 1.1.1 Befunde / bewusste Grenzen
- ✅ (0.31.0, war Befund): Gleiche Wuensche mehrerer Nutzer werden in der Bestellliste jetzt zu einer Position zusammengefasst,
  siehe R17. Die Wunschliste selbst bleibt eine Liste einzelner Wuensche.
- Die Liste laedt weiterhin bis zu 500 Eintraege auf einmal (Filter laufen im Browser); eine Seitenweise-Ladung
  (cursor-basiert) gibt es hier noch nicht.

Tests: `packages/backend/tests/security/wishlist.test.ts`, `packages/backend/tests/unit/wishlistOrder.test.ts`.
Oberflaeche manuell im Browser geprueft.

## 1.3 Aenderungen ab 0.20.0
- Das Formular "Hinzufügen" bekommt zusaetzlich Hersteller-/Material-Dropdowns aus dem bestehenden Stammdaten-Katalog
  (wie im "Neue Spule"-Dialog); eine Auswahl befuellt den freien Titel, der weiter frei editierbar bleibt.
- Auf der Spulen-Seite legt die Aktion "Zur Wunschliste" (jede Spule, jede Ansicht) einen Wunsch mit dem Titel
  "{Hersteller} {Material} {Farbe}" an - praktisch zum Nachbestellen einer Spule, die zur Neige geht.

## 1.4 Aenderungen ab 0.21.1
- Fehler behoben: Auf schmalen Bildschirmen (Handy) ueberlappten sich die Beschriftungen "Hersteller" und "Material"
  im Formular unlesbar (zu viele `flex-1`-Spalten in einer Zeile, unbrechbare Woerter liefen visuell ineinander).
  Das Formular ordnet die Felder unter `sm:` als 2-Spalten-Grid an, ab `sm:` wie bisher als Zeile.

## 1.5 Preise, Abrechnung und Zusammenfassung (ab 0.31.0)
- **R13**: `unitPriceCents` (`Int?`, 0 bis 1.000.000, ganze Cent) ist der Preis je Spule fuer die Abrechnung. Wie Status und
  `inOrder` darf ihn jeder aktive Nutzer setzen (`PATCH /api/wishlist/:id`, Sammel-Route R10), auch bei fremden Wuenschen -
  ohne Inhalt zu aendern: Titel/Menge/... zusammen mit dem Preis bei fremden Wuenschen ergeben 403. Ungueltige Betraege
  (negativ, Dezimal, Text, zu gross) 400, anonym 401. Test: `tests/security/wishlist.test.ts`
- **R14**: Tabelle `WishlistOrderCost` (gehoert zu `Manufacturer`, eine Zeile je Hersteller, Loeschen des Herstellers loescht sie):
  Nebenkosten `shippingCents`/`discountCents` (je 0 bis 1.000.000). `GET /api/wishlist/costs` und
  `PUT /api/wishlist/costs/:manufacturerId` (SCOPE user: jeder aktive Nutzer; anonym 401; krumme Betraege, fremde Schluessel,
  keine UUID 400; unbekannter Hersteller 404; zweites Setzen ueberschreibt). Jede Aenderung steht im Aenderungsprotokoll.
  `DELETE /api/wishlist/done` loescht die Nebenkosten von Herstellern, fuer die nichts mehr auf der Liste steht, damit sie nicht
  in die naechste Bestellung rutschen. Test: `tests/security/wishlist.test.ts`
- **R15**: `computeSettlement` rechnet die Abrechnung rein im Browser aus allen Eintraegen der Bestellliste (`inOrder`, unabhaengig
  von Suche/Filter): Ware je Person = Menge mal Preis; Versand minus Rabatt eines Herstellers wird nach Warenwert (groesster Rest,
  Summe exakt, Rundungs-Cent geht nie verloren) auf die Personen verteilt, die dort etwas bestellt haben (alle Warenwerte 0 =
  gleichmaessig); Eintraege ohne Hersteller haben keine Nebenkosten; Eintraege ohne Preis zaehlen als 0 und werden gemeldet
  (`missingPriceCount`). Person = Name, der beim Hinzufuegen gespeichert wurde. Test: `tests/unit/wishlistSettlement.test.ts`
- **R16**: Export der Abrechnung ohne Server: CSV (Semikolon, Dezimalkomma, BOM, Zellen mit `= + - @` am Anfang werden gegen
  Formel-Einschleusung mit `'` entschaerft) und Text zum Kopieren (Zwischenablage mit Fallback fuer HTTP ohne sicheren Kontext).
  Test: `tests/unit/wishlistSettlement.test.ts`; Oberflaeche manuell im Browser geprueft.
- **R17**: Die Bestellliste fasst Wuensche mit gleichem Hersteller, Material und gleicher Farbe (ohne Farbe: gleichem Titel,
  ohne Beachtung der Gross-/Kleinschreibung) je Hersteller zu einer Position zusammen (`WishlistOrderLine`): Menge summiert,
  Beitragende je Person aufgelistet, Auswahl (keine/teilweise/alle), Status (gemeinsam oder "gemischt") und Preis (gemeinsam oder
  "unterschiedlich") gelten fuer die ganze Position und werden per Sammel-Route auf alle zugehoerigen Wuensche geschrieben.
  Bearbeiten/Loeschen bleibt je Einzelwunsch beim Ersteller bzw. Admin (R2). Test: `tests/unit/wishlistOrder.test.ts`;
  Oberflaeche manuell im Browser geprueft.
- **R18**: Ab 0.31.0: Das Formular "Hinzufuegen" belegt den Hersteller mit dem Standard-Hersteller aus den Einstellungen vor
  (`Settings.defaultManufacturerId`, gelesen ueber `GET /api/spools/photo-settings`, das jeder aktive Nutzer darf - keine neue
  Route). `presetManufacturerId()` liefert ihn nur, wenn es ihn in der Herstellerliste gibt, sonst bleibt es bei "Beliebiger
  Hersteller". Er bleibt aenderbar; die Vorbelegung greift einmalig, nie waehrend ein Wunsch bearbeitet wird oder nachdem schon
  gewaehlt wurde, und nach dem Speichern/Abbrechen steht wieder der Standard-Hersteller im Formular. Der Titel wird dabei nicht
  vorbelegt. Test: `tests/unit/wishlistOrder.test.ts` (Logik); Oberflaeche manuell im Browser geprueft.
- **R48**: ✅ Ab 0.68.0: "Hinzugefuegt von" ist im Wunsch-Dialog waehlbar (Konten mit Zugriff auf die Filamentverwaltung, alphabetisch). Beim Anlegen darf jeder aktive Nutzer eine andere Person waehlen;
  an einem bestehenden Wunsch nur die eingetragene Person oder ein Admin (403). Die gewaehlte Person hat danach die Rechte des Besitzers, bekommt die Lieferbar-Mail und zaehlt in der Abrechnung; wer fuer
  andere eintraegt, kann den Wunsch nicht mehr aendern. Unbekannte oder nicht freigeschaltete Konten -> 400, der Name kommt aus der Datenbank, das Protokoll haelt alt und neu fest. `GET /api/wishlist/people`
  liefert nur id und Benutzername. Test: `tests/security/wishlistPeople.test.ts`, `packages/frontend/tests/unit/wishlistPersonAndClear.test.tsx`
- **R49**: ✅ Ab 0.68.0: Admins leeren die ganze Wunschliste mit "Wunschliste leeren" (`DELETE /api/wishlist/all`, SCOPE global) nach einer Rueckfrage: alle Wuensche (auch Bestellliste und Abrechnung) und die
  Versand-/Rabattbetraege. Normale Nutzer sehen den Knopf nicht (403 auf dem Server). Die geloeschten Wuensche stehen mit Menge und Person im Protokoll. Die SizzleBrothers-Liste bleibt unberuehrt.
  Test: `tests/security/wishlistClear.test.ts`, `packages/frontend/tests/unit/wishlistPersonAndClear.test.tsx`
- **R50**: ✅ Ab 0.69.0: Die Bestellbestaetigung uebernimmt auch Zubehoer und Ersatzteile (Positionen ohne Lieferform, die zu keinem Material passen) mit Preis: je Position vorhandener offener
  Zubehoer-Wunsch (Vorschlag bei passendem Namen, Schraegstrich und Mehrzahl egal), neuer Wunsch oder weglassen. Der Server belegt nur offene Zubehoer-Wuensche mit nicht groesserer Menge (sonst 400,
  alles oder nichts). Eine schon uebernommene Bestellung nimmt Zubehoer genau einmal nach, ohne Filament und ohne Versand/Rabatt (sonst 409). Positionen mit "Geschenk" (bzw. 0 Euro in Abrechnung und
  Text) werden als Geschenk gekennzeichnet; das "Credit verwenden" des Shops wird nicht verteilt.
  Test: `tests/security/wishlistOrderImportAccessory.test.ts`, `tests/unit/orderConfirmationParser.test.ts`, `packages/frontend/tests/unit/orderImportAccessory.test.tsx`
- **R51**: ✅ Ab 0.70.0: Die Abrechnung hat "Als Spulen im Bestand anlegen" und fuer Admins "Bestellung erledigt". Letzteres zeigt zuerst den Anlege-Dialog fuer bestelltes, noch nicht angelegtes
  Filament ("Nicht uebernehmen" ueberspringt, "Abbrechen"/ESC bricht ab) und fragt dann, ob die bestellten und erledigten Eintraege geloescht werden sollen ("Behalten" aendert nichts).
  `POST /api/wishlist/complete-order` (SCOPE global) loescht nur genannte Eintraege der Bestellliste mit Status bestellt/erledigt samt Versand/Rabatt ihrer Hersteller und protokolliert sie;
  anonym 401, ohne Admin 403, ungueltige Eingaben 400.
  Test: `tests/security/wishlistCompleteOrder.test.ts`, `packages/frontend/tests/unit/wishlistCompletion.test.tsx`
- **R54**: ✅ Ab 0.75.1: Die Abrechnung nennt je Position die Lieferform ("Filament mit Spule" bzw. "Nachfüllung"; bei alten Eintraegen ohne Festlegung
  "Spule oder Nachfüllung noch offen", Zubehoer ohne Angabe): in der Ansicht als Marke, in der CSV-Datei als eigene Spalte nach dem Artikel und im Text
  zum Weiterschicken in Klammern hinter dem Artikel. Test: `tests/unit/wishlistSettlement.test.ts`, `packages/frontend/tests/unit/orderImportAccessory.test.tsx`
