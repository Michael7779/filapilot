# Spulen-Verwaltung

## 1.0 Ist-Stand
- `Spool` (Material-Referenz, Hersteller-Referenz, Farbe, Ursprungs-/Restgewicht, Foto-URL,
  Kaufpreis/-datum, Lagerort) - CRUD ueber `packages/backend/src/routes/spools.ts`.
  `manufacturerId` verweist auf `Manufacturer` (siehe `manufacturers.md`), kein freier Text mehr.
  Quelle: `packages/backend/prisma/schema.prisma`
- **Seit 0.13.0 gehoert jede Spule zu einem Lager** (siehe `lager.md`): Lesen braucht `VIEWER`, Schreiben `EDITOR` im Lager der
  Spule; Auflisten verlangt `?inventoryId=<id>` (oder `all`). Der Absatz zum SCOPE-Modell unten beschreibt den Stand davor.
- **SCOPE-Modell bewusst `user`, nicht `self`**: Spulen gehoeren nicht einem einzelnen Nutzer,
  sondern dem geteilten Filament-Bestand der Instanz (2-5 Nutzer, siehe CLAUDE.md). Jeder
  eingeloggte Nutzer darf lesen/anlegen/aendern/loeschen - keine Owner-Pruefung noetig, weil es
  keinen Owner gibt. Das unterscheidet sich bewusst vom `self`-Scope bei z.B. der eigenen
  Akzentfarbe.
- Restgewicht wird aktuell nur manuell per `PATCH` gepflegt - der automatische Abzug ueber
  Druckauftraege (`PrintJob`) ist ein eigenes, noch nicht gebautes Subsystem (`stats.md`).
- Foto-Upload (`routes/spoolPhotos.ts`, `services/spoolPhotoService.ts`): `PUT/GET/DELETE /api/spools/:id/photo`
  (SCOPE user), max. 5 MB, nur JPEG/PNG/WebP (Erkennung an den Anfangsbytes, kein SVG), abgelegt unter
  `<UPLOADS_FOLDER_PATH>/spool-photos/<Spulen-ID>` (also Teil von Sicherung/Wiederherstellung), Auslieferung nur
  mit Login. Upload nur, wenn `Settings.photoUploadEnabled` an ist (sonst 403); `GET /api/spools/photo-settings`
  meldet den Schalter an die Oberflaeche. `photoUrl` ist server-verwaltet und nicht mehr ueber Anlegen/Aendern
  setzbar. Die Oberflaeche verkleinert Fotos vor dem Upload auf max. 1600 px (JPEG).
- Niedriger Bestand: Spulenkarten zeigen ab `LOW_STOCK_THRESHOLD_RATIO` (15 %) das Kennzeichen "Fast leer".
- QR-Label-Druck: rein client-seitig, kein Backend-Endpunkt noetig. Pro Spule ein Button
  ("QR-Label"), oeffnet `packages/frontend/src/components/SpoolLabelModal.tsx` mit einem
  clientseitig via `qrcode`-Paket erzeugten QR-Code (kodiert `filapilot:spool:<id>`), Material,
  Farbe und Hersteller als Text. "Drucken" ruft `window.print()`; eine globale
  `.print-only`/`visibility`-Regel in `index.css` sorgt dafuer, dass nur das Label gedruckt wird,
  unabhaengig davon, wo das Modal im DOM haengt. Dependency-Begruendung: QR-Kodierung (inkl.
  Reed-Solomon-Fehlerkorrektur) ist kein Bordmittel und nicht sinnvoll in 50 Zeilen selbst
  machbar; `qrcode` ist aktiv gepflegt und hat >5 Mio. Downloads/Woche.

## 1.1 Offene Punkte
- OP-SP3 ✅ (0.21.2): `AmsSlotAssignment.spoolId` hat jetzt `onDelete: SetNull` - Loeschen einer zugeordneten
  Spule leert das AMS-Fach, statt das Loeschen zu verhindern (`PrintJob` cascadiert schon seit 0.17.0).

## 1.2 Anforderungen
- **R1**: Jeder eingeloggte Nutzer kann alle Spulen auflisten (inkl. Material-Name).
  Test: `tests/security/spools.test.ts`
- **R2**: Jeder eingeloggte Nutzer kann eine neue Spule anlegen; Eingaben werden serverseitig
  validiert (positives Ursprungsgewicht, Restgewicht ≥ 0, gueltige `materialId`).
  Test: `tests/security/spools.test.ts`
- **R3**: Anonyme Requests (kein Session-Cookie) werden auf allen Spulen-Routen mit 401
  abgelehnt. Test: `tests/security/spools.test.ts`
- **R4**: Ein Nutzer mit `mustChangePassword=true` erreicht keine Spulen-Route (403), bis das
  Passwort geaendert wurde. Test: `tests/security/spools.test.ts`
- **R5**: Aendern und Loeschen einer Spule ist fuer jeden eingeloggten Nutzer moeglich (kein
  Owner-Konzept, siehe Ist-Stand). Test: `tests/security/spools.test.ts`
- **R6**: Jede Spule kann als druckbares QR-Label dargestellt werden (Material, Farbe, Hersteller
  + QR-Code der Spulen-ID). Rein clientseitig, keine sicherheitsrelevante Route - manuell per
  Browser-Klickpfad verifiziert (QR-Code-Canvas nicht leer, Druck-Button loest `window.print()`
  aus, ESC schliesst das Modal).
- **R7**: Foto-Routen: 401 ohne Login, 400 bei ungueltiger ID, 404 bei unbekannter Spule, 400 bei Nicht-Bildern
  (auch mit vorgetaeuschtem Content-Type, SVG) und zu grossen Dateien, 403 wenn der Foto-Upload ausgeschaltet
  ist; ein Client kann `photoUrl` nicht selbst setzen; Loeschen der Spule raeumt die Datei auf.
  Test: `tests/security/spoolPhotos.test.ts`
- **R8**: Das Kennzeichen "Fast leer" auf Spulenkarten ist rein clientseitig - manuell per Browser geprueft.
- **R9**: Ab 0.13.0: Spulen und Fotos folgen den Rechten im Lager (Fremde 404, Betrachter 403 beim Schreiben, Verschieben nur mit
  Bearbeiten in beiden Lagern). Tests: `tests/security/spoolsInventories.test.ts`, `tests/security/spools.test.ts`
- **R11**: Ab 0.14.3 lassen sich Spulen archivieren und wiederherstellen (Bearbeiter; Betrachter 403, Fremde 404, anonym 401); Listen blenden
  Archivierte standardmaessig aus (`?archived=exclude|include|only`), Restbestand/"Fast leer" zaehlen nur aktive, der Verbrauch alle. Ein Client kann
  `archivedAt`/`archiveReason` nicht selbst setzen. Test: `tests/security/spoolArchive.test.ts`
- **R12**: Jede echte Aenderung von `remainingWeightG` (manuell, Import mit Aktualisieren, spaeter Cloud-Abgleich) schreibt einen Eintrag in
  `SpoolWeightLog` (nie beim Anlegen, nie ohne Aenderung); Loeschen einer Spule entfernt ihren Verlauf, Archivieren behaelt ihn.
  Tests: `tests/security/spoolArchive.test.ts`, `tests/security/bambuImport.test.ts`
- **R10**: Ab 0.14.0 lassen sich Spulen aus der Bambu-Cloud importieren (siehe `bambu-import.md`); `Spool.bambuCloudId` markiert importierte Spulen.
- **R13**: Ab 0.15.0 lassen sich Spulen im Browser durchsuchen, filtern (Hersteller, Material, Farbe, Lagerort, Restgewicht, Kaufpreis, Fast leer), sortieren
  und zaehlen; die Logik ist rein (`packages/shared/src/spoolFilter.ts`), Oberflaeche `SpoolFilterBar.tsx`. Die Liste ist bereits auf das Lager begrenzt (keine
  serverseitige Filterung, keine Rechte-Auswirkung). Test: `tests/unit/spoolFilter.test.ts`; die Oberflaeche wurde manuell geprueft.
- **R14**: Ab 0.16.0: Ansicht (standard/compact/list/swatch) und Seitengroesse (12/24/48/96/alle) der Spulenliste werden pro Konto gespeichert (ab 0.29.1 Ansicht und ab 0.29.2 auch Seitengroesse NICHT mehr: sie werden pro Geraet nur im Browser gemerkt, siehe R34; die Konto-Felder `spoolView`/`spoolPageSize` und die Route nehmen die Werte weiter an, die Oberflaeche nutzt sie aber nicht mehr)
  (`PATCH /api/users/me/preferences`, SCOPE self, nur feste Werte, fremde userId ignoriert; Browser-Merker nur als Startwert). Die Liste zeigt alle Angaben der Spule.
  Ab 0.29.0 sitzt die Auswahl "Spulen pro Seite" oben neben der Anzahl-Zeile bei den Filtern (`SpoolPageSizeSelect`), unten
  bleibt nur das Blaettern. Tests: `tests/security/preferences.test.ts`; die Oberflaeche wurde manuell geprueft.
- **R15**: Ab 0.19.0: Eine Spule hat eine optionale zweite Farbe (`colorHex2`, zweifarbiges Filament), eine Notiz (max. 500 Zeichen) und
  Werte fuer die Admin-definierten Zusatzfelder (`customFields`, siehe `custom-fields.md`); neue Felder sind beim Anlegen optional (Weglassen = kein Wert).
  `GET /api/spools/:id/history` (VIEWER) zeigt das Aenderungsprotokoll genau dieser Spule (aus dem allgemeinen Protokoll gefiltert auf `area=SPOOL`
  und diese `entityId`, anders als das admin-only Gesamt-Protokoll). `GET /api/spools/export?inventoryId=&format=csv|json` (VIEWER, "all" nur eigene
  Lager) liefert den Bestand als Datei (CSV mit BOM fuer Excel, oder JSON). Loeschen von Drucker/Spule raeumt `PrintJob`-Eintraege jetzt kaskadierend
  auf (wie der Gewichtsverlauf). Tests: `tests/security/spoolExtras.test.ts`; die Oberflaeche (Formular, Listenansicht, Verlauf, Export-Links) wurde
  manuell im Browser geprueft. Ab 0.20.1 zeigt der Verlauf pro Eintrag zusaetzlich die Art (Angelegt/Geaendert/Ereignis) und bei Aenderungen die betroffenen Werte direkt als "vorher -> nachher" (`components/SpoolHistoryModal.tsx`), statt nur Beschreibung/Datum/Person.
- **R16**: Der CSV-Export trennt Spalten mit Semikolon (nicht Komma) und beginnt mit einer UTF-8-BOM, damit Excel mit
  deutscher Spracheinstellung die Datei per Doppelklick korrekt in Spalten aufteilt und Umlaute richtig zeigt (deutsche
  Windows-Installationen nutzen das Semikolon als Listentrennzeichen); der Kaufpreis nutzt das Komma als Dezimaltrennzeichen.
  Test: `tests/security/spoolExtras.test.ts`
- **R17**: Der Export kennt zusaetzlich `format=xlsx` (echtes Excel-Dateiformat, `exceljs` - Zahlen/Daten bleiben
  Zahl/Datum, keine Datei-Operationen auf der Platte). Die Export- und Zusatzfelder-Aktion einer Spule ("Zur
  Wunschliste") loesen den Download/das Anlegen ueber `fetch`+Blob aus statt ueber einen direkten Link
  (`lib/download.ts`): ein direkter `<a href>` auf `/api/...` wurde vom Service Worker der PWA abgefangen und
  lieferte die App-Huelle statt der Datei (`vite.config.ts`: `navigateFallbackDenylist` schliesst `/api/` jetzt aus).
  Test: `tests/security/spoolExtras.test.ts`; die Oberflaeche wurde manuell im Browser geprueft (Netzwerk-Log
  200 OK, echte `.xlsx`-Datei mit ZIP-Signatur).
- **R18**: Ab 0.21.0: Trocknungs-Protokoll - `POST /api/spools/:id/drying` (EDITOR im Lager der Spule, Zod:
  Temperatur 1-150 Grad, Dauer 1-2880 Minuten, Notiz optional max. 300 Zeichen) legt keinen eigenen Datensatz an,
  sondern einen EVENT-Eintrag im bestehenden Aenderungsprotokoll (`area=SPOOL`), damit er zusammen mit
  Anlegen/Aendern/Cloud-Ereignissen im Verlauf dieser Spule erscheint (`GET /api/spools/:id/history`,
  `components/SpoolHistoryModal.tsx` zeigt Temperatur/Dauer/Notiz direkt in der Liste). Aktion "Trocknen
  protokollieren" bei jeder Spule (`components/SpoolActions.tsx`, `components/SpoolDryingModal.tsx`).
  Test: `tests/security/spoolDrying.test.ts`.
- **R19**: Ab 0.21.1, umgekehrt in 0.22.6: Auf der Spulen-Seite sind die Filter dauerhaft sichtbar
  (`components/SpoolFilterBar.tsx`); nur die manuelle Suche ist hinter einem "Suche"-Knopf eingeklappt (ein Punkt
  am Knopf zeigt einen eingeklappt aktiven Suchtext an). Vor 0.22.6 war es umgekehrt (Filter eingeklappt, Suche
  immer sichtbar) - auf Wunsch getauscht. Alle vier Ansichten (Standard/Kompakt/Liste/Farbkacheln) zeigen die
  Aktionen einer Spule einheitlich ueber ein Drei-Punkte-Menue (`components/SpoolActions.tsx`), das per
  React-Portal an `<body>` gerendert wird, damit es nie von einem scrollenden Vorfahren (z.B. der seitlich
  scrollenden Tabelle der Listenansicht) abgeschnitten wird. Oberflaeche manuell auf Mobil- und Desktop-Breite
  geprueft.
- **R20**: Ab 0.21.2: Eine Spule hat ein optionales Leergewicht (`tareWeightG`, g). `POST /api/spools/:id/weigh`
  (EDITOR im Lager, Zod: 0-10000 g) zieht das Leergewicht vom eingegebenen Gesamtgewicht ab und setzt so das
  Restgewicht (auf 0 begrenzt, nie negativ); ohne hinterlegtes Leergewicht wird abgelehnt (400). Schreibt den
  Gewichtsverlauf (Quelle `WEIGHED`) und einen Verlauf-Eintrag wie eine manuelle Aenderung.
  Test: `tests/security/spoolWeigh.test.ts`.
- **R21**: Ab 0.21.2: Import aus Spoolman - `POST /api/inventories/:id/spoolman-import/file` (EDITOR im Ziel-Lager,
  Zod: max. 2000 Eintraege, jede Spule einzeln geprueft, kaputte/unvollstaendige gezaehlt und uebersprungen) liest
  eine hochgeladene Spoolman-Export-Datei (kein Login noetig, Spoolman ist selbst gehostet), legt fehlende
  Hersteller/Materialien an und importiert Restgewicht, Leergewicht, Notiz und Lagerort; `Spool.spoolmanId`
  verhindert Doppelimport je Lager, wie `bambuCloudId`. Anders als beim Bambu-Import gibt es keine Auswahl - alle
  gueltigen Eintraege werden auf einmal uebernommen. Offener Punkt (OP-SM1): Die Feldnamen stammen aus der
  oeffentlichen Spoolman-API-Dokumentation, sind aber nicht gegen eine echte Spoolman-Installation geprueft (wie
  OP-B1 beim Bambu-Import). Test: `tests/security/spoolmanImport.test.ts`. Ab 0.43.0: in Spoolman archivierte Spulen (`archived: true`) werden archiviert angelegt (nie mit einer ungeoeffneten
  Spule verknuepft), und ein Kommentar ueber 500 Zeichen wird gekuerzt statt die ganze Spule zu verwerfen. Test: `tests/security/spoolmanImportArchived.test.ts`.
- **R22**: Ab 0.22.0: Eine Spule hat `openedAt` (null = ungeoeffnet). Manuell angelegte Spulen sind standardmaessig
  ungeoeffnet (`alreadyOpened: true` im Anlege-Formular legt sie sofort als geoeffnet an); Cloud-/Spoolman-Import
  legen neue Spulen immer als geoeffnet an (dem Drucker/Dienst bereits bekannt). Automatisch geoeffnet wird eine
  Spule bei der ersten echten Restgewicht-Aenderung (manuell, Wiegen, Druckverbrauch - zentral in
  `recordWeightChange()`) oder der ersten AMS-Zuordnung; `POST /api/spools/:id/mark-opened` (EDITOR im Lager)
  markiert sie auch von Hand (kein Weg zurueck). Ab 0.41.0 zeigt die Spulen-Seite Tabs "Angefangene | Ungeoeffnete" (siehe R39a; vorher zwei Abschnitte untereinander)
  (nur wenn beide nicht leer sind, sonst normale Liste), mit dezenter Kennzeichnung je Karte/Zeile in allen vier
  Ansichten; Filter `unopenedOnly` und Dashboard-/Statistik-Kachel ergaenzen das. Kein Weg zurueck auf "ungeoeffnet".
  Bestehende Spulen aus Installationen vor 0.22.0 haben `openedAt` zunaechst leer (neue, nullable Spalte) - ein
  einmaliger Nachtrag beim ersten Start nach dem Update (`services/openedAtBackfill.ts`, ueber `Settings.openedAtBackfilled`
  abgesichert wie `ensureDefaultInventory`) setzt `openedAt` auf das Anlage-Datum, damit sie nicht faelschlich als
  neuer, ungeoeffneter Bestand erscheinen.
  Tests: `tests/security/spoolOpened.test.ts`, `tests/security/spoolWeigh.test.ts`, `tests/security/amsSlots.test.ts`,
  `tests/integration/openedAtBackfill.test.ts`.
- **R23**: Ab 0.22.0: Bambu-Cloud- und Spoolman-Import erkennen, wenn eine "neue" externe Spule vermutlich bereits als
  ungeoeffnete Spule im Bestand liegt (exakt gleicher Hersteller, gleiches Material, gleiche Farbe (`colorHex`),
  im selben Lager, noch nicht extern verknuepft) - sonst wuerde der Bestand doppelt gezaehlt. Beim interaktiven
  Bambu-Import zeigt die Vorschau einen Vorschlag (`BambuPreviewRow.suggestedMatch`) mit Verknuepfen/Neu-anlegen-Wahl
  (`BambuImportInput.linkToSpoolId`, serverseitig erneut geprueft - der Vorschlag der Vorschau kann inzwischen
  ueberholt sein). Beim Spoolman-Import (kein Benutzer da, um zu bestaetigen) wird bei einem eindeutigen Treffer still
  verknuepft statt neu angelegt (`summary.linked`, sichtbar im Protokoll der Spule). Der Abgleich mit der Bambu-Cloud
  fragt seit 0.52.0 stattdessen nach (siehe `bambu-import.md` R19). Mehrdeutige Treffer (mehr als eine passende ungeoeffnete Spule) werden nicht
  vorgeschlagen. Tests: `tests/security/bambuImport.test.ts`, `tests/security/spoolmanImport.test.ts`.
- **R24**: Ab 0.22.3: Der Restgewicht-Prozentwert ("X % vom Ursprungsgewicht") wird in allen vier Ansichten
  (Standard, Kompakt, Liste, Farbkacheln) einheitlich neben dem Gramm-Wert angezeigt. Zusaetzlich filtert
  `SpoolFilter.remainingMaxPercent` ("hoechstens X %") in festen 10-%-Stufen von 10 bis 90 (Dropdown statt Freitext).
  Reine Client-Logik (`packages/shared/src/spoolFilter.ts`, `remainingPercent()`), keine neue Route.
  Test: `tests/unit/spoolFilter.test.ts`; die Anzeige wurde manuell im Browser geprueft.
- **R25**: Ab 0.22.7: Die Spulen-Seite akzeptiert einen Start-Filter ueber den React-Router-Navigationszustand
  (`location.state.presetFilter`, z.B. von der "Braucht Aufmerksamkeit"-Liste des Dashboards, siehe
  `dashboard.md`) - nur beim ersten Rendern gelesen, rein clientseitig, keine sicherheitsrelevante Aenderung
  (der Filter wirkt nur auf die ohnehin schon geladene, rechtegeprueft geladene Liste). Ohne `state` wie zuvor
  `EMPTY_SPOOL_FILTER`. Die Oberflaeche wurde manuell geprueft (Link von "Fast leer" auf dem Dashboard oeffnet
  die Spulen-Seite mit bereits angehaktem "Nur fast leere").
- **R26**: Ab 0.24.0: Eine Spule hat `lastModifiedAt` (nullable `DateTime`, Prisma `@updatedAt` bleibt intern,
  wird aber nie an den Client gegeben). Gesetzt wird es ausschliesslich serverseitig per `new Date()`, nie vom
  Client (nicht in `updateSpoolInputSchema` enthalten): bei jeder manuellen Aenderung (`PATCH /:id`,
  `/archive`, `/unarchive`, `/mark-opened`, `/weigh`) sowie beim automatischen Bambu-Cloud-Abgleich
  (`bambuSyncService.ts`) und beim automatischen Verbrauch waehrend eines laufenden Drucks
  (`printJobTracker.ts`) - dort jeweils NUR, wenn sich dabei tatsaechlich ein Wert aendert (Restgewicht oder
  Archiv-Status), nicht bei jedem Abgleich-/Status-Lauf. Die manuelle AMS-Fach-Zuordnung (`amsSlotService.ts`,
  setzt nur `openedAt`) und der interaktive Bambu-Import-Assistent (`bambuImportService.ts`, eigener Quelle
  `CLOUD_IMPORT`) zaehlen bewusst NICHT dazu (Entscheidung des Users). Die Spulen-Seite zeigt in der Listenansicht
  eine Spalte "Geaendert am" mit Datum UND Uhrzeit (`lastModifiedAt`, ohne Wert faellt sie auf `createdAt`
  zurueck - `effectiveLastModifiedAt()` in `spoolFilter.ts`); "Hinzugefuegt am" zeigt ab jetzt ebenfalls die
  Uhrzeit (`createdAt` hatte sie in der Datenbank schon immer, nur die Anzeige blendete sie vorher aus - kein
  Nachtrag aus Logs noetig). Neuer Bereichsfilter in `SpoolFilterBar.tsx` ("Geaendert am", zwei `<input
  type="date">`) filtert `SpoolFilter.lastModifiedAfter`/`lastModifiedBefore` (ms, schon auf Tagesanfang/-ende
  umgerechnet) gegen den effektiven Zeitpunkt. Tests: `tests/unit/spoolFilter.test.ts`,
  `tests/security/spools.test.ts` (ignoriert vom Client mitgeschicktes `lastModifiedAt`),
  `tests/security/spoolWeigh.test.ts`, `tests/integration/printJobTracker.test.ts`,
  `tests/integration/bambuSyncService.test.ts`.
- **R27**: Ab 0.25.0: In der Listenansicht der Spulen sortiert ein Klick auf eine Spaltenueberschrift die gesamte
  gefilterte Liste (nicht nur die aktuelle Seite) auf-/absteigend (`sortSpoolsByColumn()` in
  `packages/shared/src/spoolColumnSort.ts`; Spalten: Farbe, Hersteller, Material, Lager, Duese, Bett, Restgewicht,
  Restlaenge, Lagerort, Preis, Gekauft am, Hinzugefuegt am, Geaendert am, Notiz, Status). Spulen ohne Wert stehen in
  beiden Richtungen am Ende, Gleichstand behaelt die bisherige Reihenfolge. Die Spaltensortierung hat Vorrang vor dem
  "Sortieren nach"-Dropdown und gilt innerhalb jedes Tabs "Angefangene/Ungeoeffnete" (seit 0.41.0); das Dropdown setzt sie zurueck.
  Reine Client-Logik auf der bereits rechtegeprueft geladenen Liste, keine neue Route. Test:
  `tests/unit/spoolColumnSort.test.ts`; die Oberflaeche wurde nicht im Browser geprueft (kein Dev-Server aktiv).
- **R27a**: Ab 0.39.1: Die Spulen-Suche (`matchesSearch()` in `packages/shared/src/spoolFilter.ts`) durchsucht zusaetzlich zu
  Hersteller, Material, Farbe, Lagerort und Lagername auch die Notiz (`note`). Reine Client-Logik, keine neue Route.
  Test: `tests/unit/spoolFilter.test.ts` ("Suche: findet auch Woerter aus der Notiz").
- **R28**: Ab 0.26.0: Eine Spule hat `isRefill` (Boolean, Standard `false` = "Filament mit Spule", `true` =
  "Nachfuellung" ohne Spule). Das Formular zeigt die Auswahl nur bei ungeoeffneten Spulen
  (`openedAt === null` bzw. neue Spule ohne "Schon angebrochen"); die Liste hat dazu die sortierbare Spalte
  "Lieferform" (nur bei ungeoeffneten Spulen gefuellt), die Karten zeigen "Ungeoeffnet · Nachfuellung/mit Spule", der
  Export die Spalte "Nachfuellung". Der Server validiert `isRefill` mit Zod (Nicht-Boolean -> 400) und ein PATCH ohne
  das Feld laesst den Wert unveraendert. Test: `tests/security/spoolPriceSuggestions.test.ts`,
  `tests/unit/spoolColumnSort.test.ts`.
- **R29**: Ab 0.26.0: Beim Anlegen einer Spule wird der Kaufpreis vorbelegt (`suggestPrice()` in
  `packages/shared/src/spoolPrice.ts`): 1. zuletzt eingetragener Preis fuer dieselbe Kombination aus Hersteller,
  Material und Lieferform (farbunabhaengig, auch archivierte Spulen), 2. Richtpreis des Materials fuer diese
  Lieferform, 3. kein Vorschlag. Preise der jeweils anderen Lieferform werden nie uebernommen. Die Daten kommen von
  `GET /api/spools/price-suggestions` (SCOPE: user): nur Spulen der Lager mit Mitgliedschaft
  (`accessibleInventoryIds`), liefert ausschliesslich IDs + Preis. Von Hand geaenderte Preise werden nicht mehr
  ueberschrieben. Negativ-Tests: kein Cookie -> 401, `mustChangePassword` -> 403, Preis aus fremdem Lager taucht nie
  auf (`tests/security/spoolPriceSuggestions.test.ts`); Logik: `tests/unit/spoolPrice.test.ts`.
- **R30**: Ab 0.27.0: Der Dialog "Mehrere Spulen" (`BulkSpoolModal.tsx`) legt viele Spulen in einem Schritt an:
  Hersteller + Material waehlen, Farbknoepfe (`getColorPresets`, plus eigene Farbe) anklicken - jeder Klick erhoeht den
  Zaehler der Farbe (`addBulkEntry()` in `packages/shared/src/bulkSpoolList.ts`, Gruppen je Hersteller + Material +
  Lieferform + Gewicht mit eigenem Preis, vorbelegt wie in R29). Lager, Lagerort und "schon angebrochen" gelten fuer alle.
  Server: `POST /api/spools/bulk` (SCOPE: user, `routes/spoolsBulk.ts`, `services/spoolBulkService.ts`): Rolle EDITOR im
  Ziel-Lager, Zod mit Obergrenzen (100 Eintraege, 200 Spulen, je Eintrag 50), Hersteller/Material/Kombination vorab
  geprueft, Anlage in EINER Transaktion (alles oder nichts), je Spule ein Protokoll-Eintrag. Negativ-Tests: 401,
  `mustChangePassword` -> 403, Fremder -> 404, Betrachter -> 403, zu viele/ungueltige Werte -> 400,
  falsche Material/Hersteller-Kombination -> 400 ohne angelegte Spule (`tests/security/spoolsBulk.test.ts`);
  Listenlogik: `tests/unit/bulkSpoolList.test.ts`. Die Oberflaeche wurde manuell im Browser geprueft. Seit 0.54.0 ergaenzt durch R42 (Standardwerte)
  und R43 (Schnellsuche, Kaufdatum, Lieferform je Zeile).
- **R31**: Ab 0.29.0: Die Listenansicht zeigt pro Spule sieben Kernangaben (Pfeil, Farbe, Hersteller · Material, Restgewicht, Lagerort, Status, Aktionen; bei "alle Lager" zusaetzlich das Lager) und passt ohne seitliches Scrollen auf einen Desktop-Bildschirm.
  Alle weiteren Angaben (Duese, Bett, Restlaenge, Preis, Gekauft/Hinzugefuegt/Geaendert am, Lieferform, Notiz, Zusatzfelder) stehen in einer aufklappbaren Zeile; der Pfeil in der Kopfzeile klappt alle auf/zu.
  Sortierbar bleiben alle bisherigen Spalten (die aufgeklappten Beschriftungen sind Sortier-Knoepfe). Reine Darstellung, kein Server-/Rechte-Einfluss. Die Oberflaeche wurde manuell im Browser geprueft.
- **R31a**: Ab 0.40.0 (ersetzt das Aufklappen aus R31): Die Listenansicht hat keine Pfeil-Spalte und kein Aufklappen mehr. Direkt unter jeder Spule steht eine
  kompakte Detailzeile (`SpoolListDetail.tsx`, `buildDetailItems()`) mit Duese, Bett, Restlaenge, Preis, Gekauft/Hinzugefuegt/Geaendert am, Lieferform (nur ungeoeffnet),
  Zusatzfeldern und Notiz; Angaben ohne Wert entfallen. Sortiert wird weiter ueber die Kopfzeile und "Weiter sortieren nach" (R37), die Detail-Beschriftungen sind
  keine Sortier-Knoepfe mehr. Reine Darstellung, keine Route, kein Schema. Test: `packages/frontend/tests/unit/spoolListDetail.test.tsx`;
  die Oberflaeche wurde noch nicht im Browser geprueft (Typecheck, Lint und Build laufen).
- **R32**: Ab 0.29.0: Umschalter "Normal / Kompakt" (Zeilenhoehe) fuer die Listenansicht, nur pro Browser in `localStorage` gemerkt (kein Konto-Wert, keine Schema-Aenderung). Manuell im Browser geprueft.
- **R33**: Ab 0.29.0: Ein-Klick-"Zur Wunschliste" als eigener Knopf an jeder Spule in allen Ansichten; knappe Spulen (<= 15 % Rest, nicht archiviert, `isLowStockSpool`) zeigen in Liste und Standardansicht den beschrifteten Knopf "Nachbestellen".
  Steht die Spule (Hersteller + Material + Farbe) schon als offener/bestellter Wunsch auf der Liste (`isSpoolOnWishlist`, alte Wuensche ohne Farbfeld werden am Titel erkannt, erledigte zaehlen nicht), ist der Knopf ausgegraut.
  Keine neue Route (nutzt `POST /api/wishlist`, R1/R7 in wishlist.md). Test: `tests/unit/wishlistMatch.test.ts`; Oberflaeche manuell im Browser geprueft.
- **R34**: Ab 0.29.1 (Ansicht) bzw. 0.29.2 (Seitengroesse): Ansicht und Seitengroesse der Spulenliste werden pro Geraet im Browser (`localStorage`, Schluessel `filapilot.spoolPreferences`) gemerkt, nicht im Konto - iPhone und Desktop-Browser desselben Benutzers duerfen verschieden sein.
  Ohne Merker startet ein schmaler Bildschirm (< 640 px) in "Kompakt", ein breiter in "Standard"; die Seitengroesse beginnt mit dem Standardwert. Ungueltige Merker-Werte werden verworfen. Keine Schema-/Routen-Aenderung. Test: `packages/frontend/tests/unit/spoolPreferences.test.tsx`.
- **R35**: Ab 0.31.0: Wechselt man im Spulen-Formular Hersteller oder Material, wird eine aus der Farbvorauswahl gewaehlte Farbe
  (Name UND Farbwert wie in der bisherigen Liste) zurueckgesetzt, wenn das neue Hersteller/Material-Paar sie nicht anbietet
  (`colorAfterCatalogChange`); sonst blieb z.B. "Grau" bei PLA Matte stehen. Von Hand getippte oder im Farbwert angepasste Farben
  bleiben erhalten. Test: `tests/unit/colorCatalog.test.ts`; Oberflaeche manuell im Browser geprueft.
- **R36**: Ab 0.32.0: Die Lieferform ungeoeffneter Spulen ("Filament mit Spule" / "Nachfuellung") erscheint als eigenes Symbol (`PackagingIcon`,
  Spule von der Seite in dezentem Gruen bzw. Doppelpfeil mit Filamentrolle ohne Spule in dezentem Rot; Pfeile aus Lucide `refresh-cw`, ISC) und nicht mehr im Text der
  Pille ("Ungeoeffnet"). `spoolPackaging()` liefert die Lieferform nur fuer nicht angefangene und nicht archivierte Spulen, sonst nichts.
  Platz: Standard unten rechts in der Gewichtszeile (28 px), Kompakt rechts neben der Pille (24 px), Liste eigene Spalte "Lieferform"
  zwischen Hersteller/Material und Restgewicht (26 px, bei angefangenen Spulen "-"), Farbkacheln im weissen Chip unten links auf der
  Farbflaeche (28 px). Mouseover zeigt den Namen (`title`), ein Tippen zeigt auf Touch-Geraeten eine Sprechblase ueber dem Symbol (`position: fixed`, im Bildschirm geklemmt per `placeTooltip`, schliesst bei Tippen daneben, Scrollen und nach 4 s - nicht ueber `blur`, weil Safari Buttons beim Tippen nicht fokussiert); `aria-label` fuer
  Screenreader. Reine Darstellung, keine Route, kein Schema. Test: `tests/unit/spoolPackaging.test.ts`; Oberflaeche manuell im
  Browser geprueft (alle vier Ansichten).
- **R37**: Ab 0.37.0: Die Listenansicht hat unter der Kopfzeile eine zweite Zeile "Weiter sortieren nach:" (`SpoolListSortBar.tsx`) mit Sortier-Knoepfen fuer
  alle Angaben, die sonst nur aufgeklappt sichtbar sind (Duese, Bett, Restlaenge, Preis, Gekauft am, Hinzugefuegt am, Geaendert am, Notiz); die Spalte
  "Lieferform" ist in der Kopfzeile selbst sortierbar. Die mehrzeilige Darstellung (Kernangaben + Detailzeile, R31a) bleibt unveraendert; seit 0.40.0 sind die
  Beschriftungen der Detailzeile keine Sortier-Knoepfe mehr. Sortierlogik unveraendert (R27, `sortSpoolsByColumn()`). Reine Darstellung, keine Route,
  kein Schema. Test: `packages/frontend/tests/unit/spoolListSortBar.test.tsx`; die Oberflaeche wurde noch nicht im Browser geprueft.
- **R38**: Ab 0.38.0: In der Listenansicht steht unter den Aktionen jeder Spule, zu der es weitere Spulen desselben Filaments gibt
  (gleiches Lager, Hersteller, Material und gleiche Farbe wie bei der Wunschlisten-Erkennung, ohne archivierte; `findSameFilamentSpools()` in
  `packages/shared/src/spoolSiblings.ts`), der Block "Weitere Spulen (n)": je Spule eine kleine Zeile mit Balken, Gramm und Prozent, die vollste zuerst.
  Ein Klick darauf springt zu dieser Spule (`useSpoolJump`): schaltet auf die Seite mit der Spule, setzt einen Filter zurueck, der sie ausblendet,
  scrollt die Zeile in die Mitte und hebt sie 2 Sekunden hervor (`useSpoolFocus`). Reine Client-Logik auf der bereits rechtegeprueft geladenen Liste,
  keine neue Route, kein Schema. Tests: `packages/backend/tests/unit/spoolSiblings.test.ts`, `packages/frontend/tests/unit/spoolListSiblings.test.tsx`;
  die Oberflaeche wurde noch nicht im Browser geprueft.
- **R39a**: Ab 0.41.0: Statt der zwei Abschnitte "Ungeoeffnet"/"Angefangen" untereinander zeigt die Spulen-Seite Tabs "Angefangene | Ungeoeffnete"
  (`SpoolOpenedTabs.tsx`, Logik in `useSpoolOpenedTabs.ts`, in dieser Reihenfolge, Standard-Tab "Angefangene"). Ein Klick zeigt darunter nur die Spulen
  dieses Tabs; Anzahl je Tab und "n Spulen · Gewicht" des gewaehlten Tabs stehen in der Leiste. Die Tabs erscheinen nur, wenn nach Filter beide Gruppen Spulen
  haben, sonst steht die eine Gruppe wie bisher ohne Tab-Leiste da. Sortierung (Dropdown und Spaltenklick) gilt in jedem Tab, die Seiteneinteilung zaehlt je Tab
  (Tab-Wechsel springt auf Seite 1). "Zur Spule springen" (R38, `useSpoolJump`) wechselt bei Bedarf auf den Tab der Ziel-Spule. Tastatur: Pfeil links/rechts
  wechselt den Tab. Reine Darstellung, keine Route, kein Schema. Test: `packages/frontend/tests/unit/spoolOpenedTabs.test.tsx`;
  die Oberflaeche wurde noch nicht im Browser geprueft.
- **R39b**: Ab 0.42.1 (Zod 4): Das Aendern einer Spule (`updateSpoolInputSchema`) setzt nie ein nicht mitgeschicktes Feld auf einen Standardwert zurueck (Notiz, Nachfuell-Kennzeichen, Leergewicht, zweite Farbe, eigene Felder bleiben); Standardwerte gelten nur beim Anlegen. Tests: `packages/backend/tests/unit/spoolInputSchemas.test.ts`, `tests/security/spoolExtras.test.ts`, `tests/security/spoolPriceSuggestions.test.ts`
- **R40**: Ab 0.53.0: "Bestand aufraeumen" (Knopf auf der Spulen-Seite eines Lagers, ab EDITOR) fuehrt Spulen aus der Bambu-Cloud mit schon
  angelegten, ungeoeffneten Spulen zusammen, die in Wahrheit dieselbe Rolle sind. `GET /api/inventories/:id/cleanup` (SCOPE: user,
  EDITOR) listet je nicht archivierter Cloud-Spule die ungeoeffneten, nicht archivierten, nicht verknuepften Spulen mit gleichem
  Hersteller und Material im selben Lager (Farbauswahl wie bambu-import.md R19, hoechstens 200 Zeilen). `POST` derselben Adresse nimmt
  `{ merges: [{ cloudSpoolId, targetSpoolId }] }` (Zod, 1-200, jede Spule nur einmal) und prueft in EINER Transaktion jedes Paar erneut
  (selbes Lager; Quelle Cloud-Spule; Ziel ungeoeffnet, nicht verknuepft, nicht archiviert; gleicher Hersteller und Material), sonst 409
  und nichts wird geaendert. Es bleibt die eigene Spule: Cloud-Verknuepfung, Restgewicht (hoechstens ihr Ursprungsgewicht) und
  Oeffnungsdatum kommen von der Cloud-Spule; Preis, Kaufdatum, Lagerort, Farbe, Leergewicht, eigene Felder, Foto und Notiz der eigenen
  Spule haben Vorrang (fehlt etwas, gilt der Wert der Cloud-Spule). Druckverlauf (mit nachgetragenen Kosten), Gewichtsverlauf und
  AMS-Fach wandern mit; die Cloud-Spule wird geloescht, der naechste Abgleich legt sie nicht neu an; kein zusaetzlicher
  Verbrauchseintrag; Protokoll-Eintraege fuer beide. Oberflaeche: Auswahl je Cloud-Spule ("Nicht zusammenfuehren" als Standard, schon
  gewaehlte Spulen werden nicht doppelt angeboten, alphabetisch), Knopf "Gleiche Farbe vorauswaehlen", Rueckfrage vor dem Zusammenfuehren,
  Hinweis auf vorherige Sicherung, ESC schliesst. Negativ-Tests: 401, fremder Benutzer 404, Betrachter 403, fremde/unpassende Spulen 409.
  Test: `packages/backend/tests/security/spoolCleanup.test.ts`, `packages/frontend/tests/unit/spoolCleanup.test.tsx`
- **R41**: Ab 0.54.0: "Mehrere aendern" (Knopf auf der Spulen-Seite eines Lagers, ab EDITOR) setzt Kaufpreis, Lagerort und Leergewicht in
  mehreren ausgewaehlten Spulen auf einmal. `PATCH /api/spools/bulk` (SCOPE: user, EDITOR; Zod: 1-500 Spulen ohne Doppelte, Preis
  0-1.000.000 Cent, Lagerort 1-60 Zeichen, Leergewicht 0-10.000 g, mindestens ein Feld, `overwrite` Standard false). Nur genannte Felder
  werden geaendert; ohne "ueberschreiben" nur dort, wo noch nichts steht (`plannedBulkChanges()`, gleiche Rechnung in Server und
  Oberflaeche). Alles in EINER Transaktion; ist eine Spule nicht in diesem Lager, wird nichts geaendert (404). Mit dem Preis werden
  fehlende Kosten frueherer Drucke dieser Spule nachgetragen, vorhandene bleiben. Je geaenderter Spule ein Protokoll-Eintrag.
  Oberflaeche: Filter nach Hersteller, Material und "nur Spulen mit fehlenden Angaben", alle angezeigten auswaehlen, Anzahl der
  wirklich betroffenen Spulen, Knopf fuer das Standard-Leergewicht (alle Auswahl vom selben Hersteller), Rueckfrage, ESC schliesst, der
  Dialog bleibt nach dem Speichern offen. Negativ-Tests: 401, Fremder 404, Betrachter 403, fremdes Lager 404, ungueltige Eingaben 400.
  Test: `packages/backend/tests/security/spoolBulkEdit.test.ts`, `packages/frontend/tests/unit/spoolBulkEdit.test.tsx`; Oberflaeche in
  Handy-Breite im Browser mit nachgestelltem Server geprueft.
- **R42**: Ab 0.54.0: Standardwerte fuer neue Spulen. Leergewicht je Hersteller (manufacturers.md R6), Lagerort je Lager (lager.md R17).
  Neue Spulen (Einzel-Dialog: vorausgefuellt und aenderbar; Mehrfach-Anlage: Leergewicht serverseitig; Bambu-Cloud: bambu-import.md R20)
  bekommen sie; bestehende Spulen werden nicht veraendert (dafuer R41). Beim Kaufpreis bleibt der Vorschlag aus R29.
  Test: `packages/backend/tests/security/spoolDefaults.test.ts`, `packages/backend/tests/integration/spoolDefaults.test.ts`
- **R43**: Ab 0.54.0: Der Dialog "Mehrere Spulen" hat ein Suchfeld: vorangestellte Anzahl (1-50, "5 basic weiss", "3x abs schwarz") und
  Woerter aus Material und Farbe (Umlaute auch als ae/oe/ue/ss), hoechstens 8 Treffer, Materialien mit vorhandenen Spulen zuerst, nur
  Materialien des gewaehlten Herstellers; Enter oder Klick legt die Anzahl in die Liste, Pfeiltasten waehlen, ESC leert zuerst das Feld.
  Dazu Kaufdatum fuer die ganze Bestellung (Vorgabe heute, leer bei "schon angebrochen"; Server: `purchasedAt` als ISO-Datum, sonst
  400) und die Lieferform je Zeile der Liste.
  Test: `packages/frontend/tests/unit/bulkOrder.test.tsx`, `packages/backend/tests/security/spoolDefaults.test.ts`
- **R44**: Ab 0.54.0: Der Dialog zum Anlegen und Bearbeiten einer Spule hat ein Feld "Kaufdatum"; unveraendert gespeichert bleibt der
  vorhandene Wert samt Uhrzeit.
  Befund (2026-12-03, behoben in 0.54.0): Jedes Bearbeiten einer Spule sendete `purchasedAt: null` und loeschte ein vorhandenes
  Kaufdatum (zum Beispiel aus dem Spoolman-Import).
  Test: `packages/frontend/tests/unit/spoolBulkEdit.test.tsx`
- **R45**: Ab 0.54.1 (ersetzt in R40 die Regel von "Gleiche Farbe vorauswaehlen"): Vorausgewaehlt wird nur eine ungeoeffnete Spule, die schon
  da war (Kaufdatum, sonst Anlege-Tag), bevor die Cloud-Spule in FilaPilot erschien (`wasInStockBefore()`, Kalendertag, gleicher Tag zaehlt).
  Reichen die Spulen nicht, bekommen zuerst die Cloud-Spulen mit dem hoechsten Fuellstand eine (`preselectCleanup()`). Gibt es zeitlich
  keine, steht ein Hinweis in der Zeile; eine von Hand gewaehlte spaetere Spule bekommt eine Warnung, bleibt aber moeglich (der Server
  erzwingt die Zeitregel bewusst nicht, weil man seinen Bestand auch nachtraeglich erfassen kann).
  Befund (2026-12-03, behoben in 0.54.1): Die Vorauswahl verglich nur Material und Farbe und ging die Cloud-Spulen von alt nach neu durch.
  Fast leere Spulen vom 02.10. bekamen die am 20.10. angelegten ungeoeffneten Spulen, die neue volle Spule vom 29.11. ging leer aus.
  Test: `packages/frontend/tests/unit/spoolCleanup.test.tsx`
- **R46**: Ab 0.55.0: "Wiegen" (`POST /api/spools/:id/weigh`), Leergewicht in R41 und die Standardwerte aus R42 gelten nur in Lagern, die
  Leergewicht verwenden - siehe lager.md R18.
- **R47**: Ab 0.73.0 (ersetzt in R27a die einfache Teilwort-Suche): Die Freitext-Suche der Spulenliste (`spoolMatchesSearch()` in `packages/shared/src/spoolSearch.ts`)
  verlangt, dass jedes Suchwort passt (Reihenfolge egal): als Teil von Hersteller, Material, Farbe, Lagerort, Lager oder Notiz, als Farbfamilie
  (`colorFamilyOfHex()` in `colorFamily.ts`: schwarz, weiss, grau, rot, orange, gelb, gruen, tuerkis, blau, lila, rosa, braun, beige, aus dem Farbwert
  beider Farben; auch englische Woerter wie "gray") oder - ab fuenf Zeichen - mit einem Tippfehler. Umlaute, ae/ue und ss/ß gelten gleich. "PLA grau" findet
  so PLA und PLA Matte in allen grauen Farben, auch wenn der Farbname kein "grau" enthaelt. Die Farbfamilie ist eine grobe Suchhilfe, keine Farbmessung.
  Ab 0.74.0 ist das Suchfeld am Desktop (ab Tailwind-Breite md) immer sichtbar; nur auf dem Handy steckt es hinter dem Knopf "Suche" (`SpoolFilterBar.tsx`, Test `packages/frontend/tests/unit/spoolFilterBarSearch.test.tsx`).
  Reine Client-Logik auf der bereits rechtegeprueft geladenen Liste, keine neue Route und keine neue Tabelle. Test: `tests/unit/spoolSearch.test.ts`, `tests/unit/spoolFilter.test.ts`
- **R48**: Ab 0.75.0: Im Export werden Texte, die eine Tabellenkalkulation als Formel lesen wuerde, als Text ausgegeben (CSV entschaerft, Excel als Textzelle). Die Excel-Datei erzeugt `write-excel-file` (ersetzt `exceljs` in R17). Test: `packages/backend/tests/security/spoolExtras.test.ts`
- **R49**: Ab 0.82.0: In der Listen-Ansicht eines Lagers (ab EDITOR, nicht in "Alle Lager" und nicht in den anderen Ansichten) hat jede Spule ein
  Haekchen, die Kopfzeile eines fuer alle angezeigten. Solange etwas markiert ist, steht unten eine Leiste mit Anzahl (und wie viele davon gerade
  nicht sichtbar sind), "Alle gefilterten markieren", "Auswahl aufheben" und den Aktionen: in anderes Lager verschieben (Dialog wie bisher),
  Notiz, Angaben, auf die Wunschliste, als geoeffnet markieren, archivieren, wiederherstellen. Die Markierung gilt je Lager und wird nach einer
  Aktion geleert; hoechstens 500 Spulen. Wunschliste: je Filament (Hersteller, Material, Farbe) ein Wunsch ueber die bestehende Route, schon
  vorhandene Wuensche werden uebersprungen. Gesammeltes Loeschen gibt es bewusst nicht. Test: `packages/frontend/tests/unit/spoolSelection.test.tsx`;
  Markieren, Notiz, Verschieben, Wunschliste und Handy-Breite im Browser mit Wegwerfdaten geprueft.
- **R50**: Ab 0.82.0 (erweitert R41): `PATCH /api/spools/bulk` nimmt auch `purchasedAt` ("JJJJ-MM-TT"; vorhandene Daten nur mit `overwrite`) und
  `note` (`append` | `replace` | `remove`, unabhaengig von `overwrite`). Anhaengen trennt mit "; " und haengt denselben Text nicht zweimal an; wuerde
  eine Notiz laenger als 500 Zeichen, wird nichts geaendert (400). Eine Notiz aus der Bambu-Cloud fuellt weiterhin nur ein leeres Notizfeld
  (nach "entfernen" kann der naechste Abgleich sie also wieder eintragen). Test: `packages/backend/tests/security/spoolBulkEdit.test.ts`
- **R51**: Ab 0.82.0: `POST /api/spools/bulk/state` (SCOPE: user, EDITOR; Aktion `markOpened` | `archive` | `unarchive`, 1-500 Spulen ohne Doppelte)
  wirkt nur auf Spulen, die noch nicht in dem Zustand sind, mit denselben Regeln und Protokoll-Eintraegen wie bei einer einzelnen Spule. Ist eine
  Spule nicht in diesem Lager, wird nichts geaendert (404). Negativ-Tests: 401, Fremder 404, Betrachter 403, ungueltige Eingaben 400.
  Test: `packages/backend/tests/security/spoolBulkState.test.ts`
- **R52**: Ab 0.83.0: "Inventurliste drucken" auf der Spulen-Seite (auch fuer Betrachter und in "Alle Lager") oeffnet eine Vorschau der gefilterten Spulen
  ohne archivierte: je angebrochener Spule eine Zeile, gleiche ungeoeffnete (Hersteller, Material, Farbe, Lieferform) zusammengefasst mit Stueckzahl und
  Feld "gezaehlt"; sortiert nach Lager (nur "Alle Lager"), Lagerort (ohne Lagerort dahinter nach Material), Material und Farbe; Kaestchen zum Abhaken,
  Notiz als Bemerkung, sechs Leerzeilen fuer Fundstuecke; im Kopf Lager, Datum, Anzahl ("x von y" bei Filter) und Unterschriftsfelder. Beim Drucken wird
  nur das Blatt ausgegeben, ueber mehrere Seiten mit wiederholter Kopfzeile und Seitenzahl. Keine neue Route, keine neue Abfrage.
  Ab 0.87.1 stehen "Druckdatei pruefen" und "Inventurliste drucken" als Knoepfe im Kopf der Seite neben "Aus Cloud aktualisieren".
  Test: `packages/frontend/tests/unit/spoolPageHeader.test.tsx`
  Test: `packages/frontend/tests/unit/inventorySheet.test.tsx`; Vorschau im Browser und Ausdruck als PDF mit Edge geprueft.
- **R53**: Ab 0.86.0: "Druckdatei pruefen" auf der Spulen-Seite (auch fuer Betrachter). Eine geslicte `.gcode.3mf` oder G-Code-Datei wird
  ausschliesslich im Browser gelesen (kein Upload, keine neue Route, nichts gespeichert oder gebucht). Je Filament stehen Profilname, Farbe und
  Gramm da, bei mehreren Platten waehlbar je Platte oder zusammen. Vorgeschlagen wird eine Spule derselben Materialart (nie archiviert oder leer):
  gleiches Produkt vor aehnlicher Farbe, dann genug Rest, angebrochen, kleinerer Rest; ohne passende Art stehen alle Spulen zur Wahl. Die
  Anzeige nennt den Rest danach bzw. die fehlende Menge und ob weitere Spulen desselben Filaments reichen; mehrere Filamente aus derselben
  Spule zaehlen zusammen. G-Code ohne Grammangabe wird mit Erklaerung abgelehnt (ungeslicte Dateien: bis 0.86.0 abgelehnt, seither R54); laesst sich im G-Code die
  Filament-Nummer nicht zuordnen, wird keine Farbe geraten.
  Threat-Model: Missbrauch waere eine praeparierte Datei (auch von Dritten zugeschickt), die den Browser der waehlenden Person lahmlegt oder
  Inhalte einschleust. Groessen beim Lesen und Entpacken sind begrenzt, alle Werte werden nur als Text angezeigt, nichts geht an den Server.
  Test: `packages/frontend/tests/unit/printFile.test.ts`, `packages/frontend/tests/unit/printFileMatch.test.ts`,
  `packages/frontend/tests/unit/printFileCheck.test.tsx`
- **R54**: Ab 0.87.0: "Druckdatei pruefen" nimmt auch `.stl` und ungeslicte `.3mf`-Projekte an und schaetzt den Verbrauch im Browser aus dem
  Netz (dichte Huelle aus Waenden, Deckel und Boden plus Fuellung; Stuetzen und Spuelabfall fehlen). Ein Bambu-/Orca-Projekt liefert Filamente,
  Farbe, Dichte, Waende, Fuellung (auch je Objekt/Teil), Platten und Lage; Aenderungs-, Blocker- und Abzugsteile und nicht druckbare Objekte
  zaehlen nicht. Bei STL und schlichter 3MF waehlt man Material, Waende und Fuellung. Angezeigt wird keine Grammzahl, nur "reicht deutlich" (ab dem
  1,5-Fachen, bei zu erwartenden Stuetzen dem 2,5-Fachen, je plus 5 g), "reicht nicht" (unter drei Vierteln) oder "knapp - bitte slicen", immer
  als Schaetzung gekennzeichnet; Hinweise bei Ueberhaengen und bemalten Flaechen. Die Schaetzung wurde an 48 Vergleichswerten aus Bambu Studio
  2.9.2 geprueft (P1S, 0,20 mm, PETG; meist einfache Testkoerper): ohne Stuetzen ab 1 g zwischen 26 % zu hoch und 6 % zu niedrig.
  Threat-Model: wie R53 (praeparierte Datei). Dateigroesse, entpackte Menge, Verschachtelung und Dreiecke sind begrenzt, nichts geht an den Server.
  Test: `packages/frontend/tests/unit/printFileModel.test.ts`, `packages/frontend/tests/unit/printFileEstimate.test.ts`,
  `packages/frontend/tests/unit/printFileCheck.test.tsx`
