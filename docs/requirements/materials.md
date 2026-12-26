# Material-Stammdaten

## 1.0 Ist-Stand
- `Material` (Name, Hersteller optional, Duesen-Temperaturbereich, Betttemperatur) als eigene
  Tabelle, damit Spulen darauf verweisen statt Material-Angaben pro Spule zu duplizieren.
  `manufacturerId = null` heisst "allgemein" (gilt fuer jeden Hersteller), sonst ist es ein Produkt
  dieses Herstellers (z.B. "PLA Basic" von Bambu Lab) mit dessen Richttemperaturen.
  Quelle: `packages/backend/prisma/schema.prisma`, `packages/backend/src/routes/materials.ts`
- Name ist je Hersteller eindeutig (ohne Gross-/Kleinschreibung), geprueft im Code, weil ein
  DB-Unique mit `NULL` mehrere allgemeine Duplikate zulassen wuerde.
- Mitgelieferte Vorlagen (ca. 90 Materialien fuer 22 Hersteller + allgemeine, Stand 0.21.2) in
  `packages/backend/src/services/catalogData.ts`, eingespielt von `catalogService.ts` beim ersten
  Abruf der Listen. `Settings.catalogVersion` merkt sich den Stand; bei Version-Erhoehung werden nur
  *fehlende* Eintraege nachgetragen, geaenderte/geloeschte bleiben unberuehrt. Die Temperaturen sind
  Richtwerte aus allgemeinem Wissen, nicht einzeln am Datenblatt geprueft.
- Lesen + Anlegen: `SCOPE: user`. Aendern + Loeschen: `SCOPE: global` (nur Admin), Pflege im
  Frontend unter Einstellungen -> Hersteller/Materialien (`CatalogSettings.tsx`).
- Spulen-Formular: erst Hersteller waehlen, dann Material. Ab 0.23.2 (`availableMaterialsFor()`,
  `packages/shared/src/availableMaterials.ts`): zeigt NUR die eigenen Produkte des Herstellers, wenn er
  welche hat (z.B. nur Bambu Labs eigene Linien, kein fremdes generisches "PLA" darunter); allgemeine
  Materialien (kein Hersteller) erscheinen nur als Fallback fuer einen Hersteller ganz ohne eigenes
  Material (frisch angelegt/unbekannt) oder solange noch keiner gewaehlt ist. Temperaturen werden unter
  der Auswahl und auf der Spulenkarte angezeigt. Der Server lehnt ein herstellerfremdes Material an einer
  Spule ab.
  Befund (behoben 0.23.2): bis 0.23.1 wurden zusaetzlich alle allgemeinen Materialien angezeigt, deren
  Name nicht EXAKT mit einem eigenen Produkt des Herstellers kollidierte - bei Herstellern mit eigenen
  Markennamen (z.B. Bambu Lab "PLA Basic" statt "PLA") blieben so fremde generische Eintraege wie "PLA"
  sichtbar, obwohl der Hersteller sie gar nicht unter diesem Namen fuehrt.

- Statistik nach Material-Typ: `materialTypeOf()` (`packages/shared/src/materialType.ts`) ordnet Produktnamen
  ("PolyLite PLA", "PLA Silk", "PLA+") ihrem Grundmaterial ("PLA") zu; PETG, PETG-CF, PLA-CF, PA-CF getrennt.
  Es ist eine Namens-Heuristik, kein gepflegtes Feld: Unbekanntes bleibt unter seinem eigenen Namen stehen.
  Die Statistik-Seite zeigt zusaetzlich zur Auswertung nach Material-Name eine nach Typ.

- Ab 0.23.0: Die Farb-Vorauswahl im Spulen-Formular (`SpoolColorFields.tsx`) richtet sich nach der
  gewaehlten Hersteller+Material-Kombination (`getColorPresets()`, `packages/shared/src/manufacturerColorCatalog.ts`) -
  z.B. zeigt Bambu Lab PLA Basic "Jade-Weiß" statt eines generischen "Weiß". Manuell im Code gepflegte
  Momentaufnahme (Stand 2026-09, aktuell nur Bambu Lab), kein automatischer Abgleich mit Hersteller-Shops
  (siehe OP-M3). Ohne passende Kombination (oder bevor Hersteller/Material gewaehlt sind) gilt die bisherige
  generische Liste als Fallback - nie eine kombinierte Liste ueber mehrere Materialien hinweg.

## 1.1 Offene Punkte
- OP-M2 ✅ (0.21.2): Betttemperatur kann jetzt ein Bereich sein, siehe R9.
- OP-M3: Farb-Vorauswahl nur fuer Bambu Lab gepflegt (ab 0.31.0 alle Filament-Linien des Bambu-Lab-Shops, siehe R14); andere
  Hersteller nutzen die generische Liste. Automatischer Abgleich mit Hersteller-Shops wurde bewusst
  verworfen (keine offizielle API, Daten tief im JS-DOM, Bruchgefahr bei Shop-Aenderungen, moegliche
  AGB-Konflikte) - Erweiterung auf weitere Hersteller bleibt manuelle Pflege in
  `manufacturerColorCatalog.ts`, wenn der User das moechte.

## 1.2 Anforderungen
- **R1**: Nur eingeloggte Nutzer koennen Materialien lesen. Test: `tests/security/materials.test.ts`
- **R2**: Nur eingeloggte Nutzer koennen Materialien anlegen; Name je Hersteller eindeutig
  (409). Test: `tests/security/materials.test.ts`
- **R3**: Aendern/Loeschen nur durch Admin (401 ohne Login, 403 als Nutzer).
  Test: `tests/security/materials.test.ts`
- **R4**: Ein Material, das noch von Spulen genutzt wird, kann nicht geloescht werden (409).
  Test: `tests/security/materials.test.ts`
- **R5**: Mitgelieferte Materialien werden eingespielt. Test: `tests/security/materials.test.ts`
- **R6**: Eine Spule darf kein Material eines anderen Herstellers haben (400).
  Test: `tests/security/spools.test.ts`
- **R7**: Produktnamen werden dem richtigen Material-Typ zugeordnet, Unbekanntes bleibt unveraendert.
  Test: `tests/unit/materialType.test.ts`
- **R8**: Ab 0.18.0 hat ein Material eine optionale Dichte (g/cm³, 0 < x ≤ 10, sonst 400) fuer die ungefaehre
  Restlaengen-Anzeige der Spule (`estimateRemainingLengthM`, Standard-Durchmesser 1,75mm, keine Messung). Die
  mitgelieferten Materialien bekommen eine typische Dichte anhand ihres Namens (`catalogData.ts::densityFor`);
  bestehende Materialien ohne Dichte werden beim Update einmalig nachgetragen (nur wenn noch leer), Admin-Aenderungen
  bleiben unberuehrt. Test: `tests/security/materials.test.ts`, `tests/unit/spoolLength.test.ts`
- **R9**: Ab 0.21.2 hat ein Material zusaetzlich zu `bedTempC` ein optionales `bedTempMaxC` (0-150 °C) fuer einen
  Bett-Temperatur-Bereich (z.B. "60-80 °C"); weglassen (`null`) bedeutet weiterhin ein Einzelwert wie zuvor.
  Test: `tests/security/materials.test.ts`
- **R10**: Ab 0.23.0 liefert `getColorPresets(manufacturerName, materialName)` fuer eine bekannte
  Hersteller+Material-Kombination deren eigene Farbnamen, sonst die generische Liste; unterschiedliche
  Material-Linien desselben Herstellers liefern unterschiedliche Listen (keine kombinierte Gesamtliste).
  Test: `tests/unit/manufacturerColorCatalog.test.ts`
- **R11**: Ab 0.23.2 liefert `availableMaterialsFor(materials, manufacturerId)` nur die eigenen Produkte
  eines Herstellers, sofern er welche hat; generische (herstellerlose) Materialien nur als Fallback ohne
  gewaehlten Hersteller oder fuer einen Hersteller ganz ohne eigenes Produkt. Test: `tests/unit/availableMaterials.test.ts`
- **R12**: Ab 0.26.0: Ein Material hat zwei optionale Richtpreise in Cent je Spule (`priceRefillCents` =
  Nachfuellung, `priceWithSpoolCents` = Filament mit Spule; `Int?`, 0 bis 1.000.000). Pflege nur ueber die
  Admin-Routen der Materialien (Nutzer -> 403; negative oder krumme Werte -> 400), Eingabe in Einstellungen ->
  Filamente. Sie dienen als Vorbelegung des Kaufpreises (siehe `spools.md` R29). Die mitgelieferte Vorlage
  (`catalogData.ts`, `CATALOG_VERSION` 4) enthaelt fuer Bambu Lab die guenstigsten Staffelpreise (ab 10 Spulen, je
  1 kg) aus dem Bambu-Lab-EU-Shop, Stand 2026-10-04; PVA nur als 0,5-kg-Spule. Beim Einspielen der Vorlage werden
  Preise bei bestehenden Materialien nur nachgetragen, wenn BEIDE Preise leer sind - nie ueberschrieben. Neu in der
  Vorlage: Bambu Lab "PETG Basic" und "PETG Translucent". Tests: `tests/integration/catalogPrices.test.ts`,
  `tests/security/spoolPriceSuggestions.test.ts`.
- **R13**: Ab 0.27.0: `getColorPresets()` kennt eigene Farben fuer Bambu Lab "PETG Basic" (inkl. "Natur" mit geschaetztem Hex-Wert) und "PETG Translucent" (Namen
  wie im Bambu-Lab-EU-Shop, Stand 2026-10-04; die Hex-Werte sind aus den Farbmustern dort gemessene Naeherungen, kein
  offizieller Farbcode). Test: `tests/unit/manufacturerColorCatalog.test.ts`.
- **R14**: Ab 0.31.0: Der Bambu-Lab-Katalog ist vollstaendig. `CATALOG_MATERIALS` fuehrt alle Filament-Linien des Bambu-Lab-EU-Shops
  (u.a. PLA Wood, Marble, Galaxy, Sparkle, Metal, Glow, Aero, Pure, Translucent, Silk+, Silk Multi-Color, Tough+, Basic Gradient,
  PETG Matte/-CF, ABS-GF, ASA-CF/Aero, PC FR, PA6-GF, PET-CF, PPA-CF, PPS-CF, TPU for AMS/85A/90A, die Support-Materialien), mit
  Temperaturen aus der Bambu-Lab-Wiki "Filament guide" (nicht einzeln gelistete Linien von der Materialfamilie abgeleitet);
  `CATALOG_VERSION` 6, fehlende Materialien werden bei bestehenden Installationen nachgetragen (bestehende bleiben
  unberuehrt). `getColorPresets()` liefert zu JEDEM dieser Materialien eine eigene Farbliste mit allen im Shop gelisteten
  Farben (deutsche Namen wie im Shop, Stand 2026-10-17; Hex = Mittelwert des Farbmusters, Naeherung; durchsichtige Muster
  #E0E0E0; "Natur" bei PETG Basic bleibt als Schaetzwert; die alte Liste "PLA Silk" bleibt fuer aeltere Spulen). Fuer den Import
  vom Drucker gilt weiter die bisherige exakte Farbwert-Zuordnung (`legacyImportColors.ts`, z.B. #00AE42 = "Bambu-Grün"),
  zuerst aber die neue Liste (`importColorName`). Preise der neuen Linien sind leer (unbekannt). Tests:
  `tests/unit/bambuCatalog.test.ts`, `tests/unit/manufacturerColorCatalog.test.ts`, `tests/unit/colorCatalog.test.ts`,
  `tests/integration/catalogPrices.test.ts`.

## 1.3 Eigenschaften der Materialarten und Vergleich (ab 0.65.0)

Threat-Model: Lesen darf jeder mit Freigabe der Filamentverwaltung, Aendern und Zuruecksetzen nur ein Admin (serverseitig `requireRole("ADMIN")`, nicht nur ausgeblendete
Knoepfe); Eingaben werden mit Zod geprueft (Bereiche, Bezeichnung ohne Markup/Steuerzeichen, hoechstens 200 eigene Arten), die ID und der Schluessel kommen nie vom Client.
Die neue Tabelle `material_profiles` gehoert zum Modell Material: die Materialart ergibt sich aus dem Namen (`materialTypeOf`).

- **R48**: ✅ Ab 0.65.0: Zu jeder Materialart (PLA, PETG, ABS, ASA, HIPS, PA, PA-CF, PC, PETG-CF, PLA-CF, PVA, TPU) gibt es Eigenschaften zum Vergleichen: Bewertungen 1 bis 5
  (Druckbarkeit, Festigkeit, Zaehigkeit, Hitzebestaendigkeit, Flexibilitaet, Wetterfestigkeit), Duesen- und Betttemperatur, Gehaeuse noetig, Trocknen (0 bis 2), gehaertete Duese,
  Geruch (0 bis 2), Verzug (0 bis 2) und "Gut fuer". Standardwerte stehen im Code (`DEFAULT_MATERIAL_PROFILES`, Richtwerte, keine Datenblattwerte); in der Datenbank stehen nur
  geaenderte oder zusaetzliche Eintraege (`mergeMaterialProfiles`). Test: `tests/unit/materialProfile.test.ts`
- **R49**: ✅ Ab 0.65.0: `GET /api/material-profiles` (SCOPE user), `PUT /api/material-profiles/:type` und `DELETE /api/material-profiles/:type` (SCOPE global, nur Admin; Zuruecksetzen auf den
  Standard bzw. Entfernen einer eigenen Art). Gross-/Kleinschreibung der Art zaehlt nicht, ungueltige Werte oder Bezeichnungen 400, ohne eigene Werte beim Zuruecksetzen 404, jede
  Aenderung im Aenderungsprotokoll. Test: `tests/security/materialProfiles.test.ts` (401, 403, 400, 404)
- **R50**: ✅ Ab 0.65.0: Seite "Vergleich" (`/vergleich`, Seitenleiste, auf dem Smartphone ueber den Link "Sorten vergleichen" im Dashboard): bis zu drei Materialarten ueber Dropdowns
  (alphabetisch, jede Art nur in einer Spalte, die erste Spalte immer belegt), der beste Wert einer Bewertungszeile hinterlegt, Nachteile gelb, Spulen auf Lager im gewaehlten Lager.
  Die Auswahl wird im Browser gemerkt, `?typ=PETG` stellt eine Art in die erste Spalte; ohne Vorgabe die drei Arten mit den meisten Spulen. Tests:
  `packages/frontend/tests/unit/compareSelection.test.ts`, `compareTable.test.tsx`, `navAccess.test.ts`
- **R51**: ✅ Ab 0.65.0: Einstellungen -> Filamente (nur Admins): Eigenschaften ansehen, im Dialog mit gefuehrter Auswahl aendern, auf den Standard zuruecksetzen und fuer weitere vorhandene
  Materialarten anlegen. Test: `tests/security/materialProfiles.test.ts`
- **R52**: ✅ Ab 0.66.0: In der Listenansicht der Spulen zeigt jede Spule unter den Angaben einen zugeklappten Bereich "Eigenschaften von <Art>" (Bewertungen, Hinweise wie Gehaeuse/Trocknen/gehaertete Duese,
  Temperaturen, "Gut fuer") und den Link "Mit anderen vergleichen" (`/vergleich?typ=<Art>`). Die Art ergibt sich aus dem Materialnamen (`materialTypeOf`); ohne Profil erscheint nichts. Geladen wird
  einmal (`useMaterialProfileStore`), Aenderungen im Katalog gelten sofort. Eigene Texte werden nie als Markup ausgegeben. Test: `packages/frontend/tests/unit/materialProfileSummary.test.tsx`
- **R53**: ✅ Ab 0.67.0: Auf der Vergleichsseite fragt der Auswahlhelfer "Welches Filament passt?" nach dem Verwendungszweck (Dropdown, alphabetisch; ab 0.71.0 elf Zwecke, u. a. Zahnraeder, Elektronikgehaeuse, stossfest, Spielzeug) und der Ausstattung (Gehaeuse, gehaertete Duese, Trockner, Abzug).
  Arten, die mit der Ausstattung nicht gehen (Gehaeuse noetig, Carbonfaser, stark zu trocknen, starker Geruch), erscheinen nie als Empfehlung, sondern mit Grund in einer Liste. Die uebrigen werden je Zweck gewichtet
  bewertet (0-100 %); empfohlen werden hoechstens drei ab 50 %, bei Gleichstand gewinnt die Art mit mehr Spulen auf Lager. Jede Antwort belegt die Vergleichstabelle sofort mit den Vorschlaegen vor (ab 0.72.0; ohne passende Art bleibt sie unveraendert); "Diese vergleichen" stellt sie nach eigenen Aenderungen wieder her. Antworten bleiben im Browser
  gespeichert und werden beim Laden geprueft (Muell faellt auf die Vorgabe zurueck). Reine Browser-Logik, keine neue Route und keine neue Tabelle. Test: `packages/frontend/tests/unit/filamentAdvisor.test.tsx`
- **R58**: ✅ Ab 0.80.0: Bei der Hitzebestaendigkeit steht neben den Balken eine Temperatur ("bis ca. 87 °C", Vergleichsseite und Eigenschaften unter einer Spule): Richtwert, bis zu dem ein Teil
  unter leichter Last formstabil bleibt. In der Vergleichszeile gilt dann die hoechste Temperatur als bester Wert (ohne Temperatur bei einer der Arten: nach den Balken). Admins aendern den Wert im
  Eigenschaften-Dialog (ganze Grad 30 bis 400, serverseitig geprueft); leer = Standardwert der Art, eigene Arten ohne Wert zeigen nur Balken. Spalte `heatResistanceC` ist optional. Werte fuer PLA,
  PETG, ABS, ASA, PC und PA-CF nach Datenblaettern von Bambu Lab (0,45 MPa), die uebrigen geschaetzt. Tests: `tests/unit/materialProfile.test.ts`, `tests/security/materialProfiles.test.ts`,
  `packages/frontend/tests/unit/compareTable.test.tsx`, `materialProfileSummary.test.tsx`
