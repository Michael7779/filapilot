# Import aus der Bambu-Cloud

Design: `docs/design/bambu-import.md`. Umgesetzt in Version 0.14.0.

## 1.0 Ist-Stand
- Auf der Spulen-Seite eines Lagers (Rolle Bearbeiter oder Besitzer) gibt es **Aus Bambu-Cloud importieren**
  (`components/BambuImportModal.tsx`): Anmelden (E-Mail, Passwort, Region) -> ggf. E-Mail-Code -> Vorschau mit Auswahl ->
  Import mit Ergebnis. Ausweichweg: eine JSON-Datei mit der Filamentliste (Feld `hits` oder eine Liste).
- Backend: `routes/bambuImport.ts` unter `/api/inventories/:id/bambu-import` (`login`, `verify`, `file`, `:sessionId/preview`,
  `:sessionId/import`, `DELETE :sessionId`), `services/bambuCloudClient.ts` (austauschbarer Zugriff auf die inoffizielle Schnittstelle,
  feste Adressen `api.bambulab.com`/`.cn`), `services/bambuImportSessions.ts` (Sitzungen nur im Speicher, 15 Minuten, max. 3 je Benutzer),
  `services/bambuImportService.ts` (Zuordnung, Vorschau, Import in einer Transaktion).
- Zuordnung: Hersteller nach Name (ohne Gross-/Kleinschreibung, sonst angelegt), Material nach Name beim Hersteller oder allgemein (sonst
  angelegt, Temperaturen vom allgemeinen Material gleichen Typs, sonst 190-230/60), Farbname = naechster deutscher Name zum Hex-Wert,
  Gewicht = `netWeight`/`totalNetWeight` (begrenzt), Lagerort = Druckername bei "im Drucker". `Spool.bambuCloudId` (nur Index, keine DB-Eindeutigkeit, siehe `install.md` R3) erkennt schon importierte Spulen je Lager; Doppelimport wird im Code verhindert.
- Passwort und Token werden nie gespeichert, geloggt, protokolliert oder zurueckgegeben; das Token wird nach dem Import, beim Abbrechen,
  nach 15 Minuten und beim Neustart verworfen. Anmeldeversuche sind streng begrenzt (10 je 15 Minuten und IP).
- Seit 0.14.4: gemerkte Verbindung je Lager (`routes/bambuConnection.ts`: `GET/DELETE /connection`, `POST /sync`, `POST /from-connection`), Abgleich
  (`services/bambuSyncService.ts`), Token-Verwaltung (`services/bambuConnectionService.ts`); Design in `docs/design/archiv-sync-statistik.md`.
- Neuer Fehlercode `UPSTREAM_ERROR` (502) fuer "Bambu nicht erreichbar / blockiert / unerwartete Antwort".

## 1.1 Offene Punkte
- OP-B1 ✅ (2026-11-23): Die echte Schnittstelle ist geprueft. Erster Praxistest (2026-09-26, Konto des Nutzers): Die Anmeldung erreicht die
  Cloud (Bot-Schutz kein Problem, es kam ein E-Mail-Code); der Schritt "Code anfordern" antwortet mit HTTP 200 ohne lesbares JSON und wurde
  zunaechst faelschlich als Fehler gewertet (behoben in 0.14.2, Test mit gefaelschten Antworten). Zweiter Praxistest (2026-11-23, Version 0.42.1,
  Konto des Nutzers, Test-Lager): Anmeldung mit E-Mail-Code, Spulenliste und Import laufen durch - 22 Spulen neu angelegt, 0 uebersprungen, die
  Anzahl stimmt mit der Bambu-App ueberein; Hersteller, Material, Farbe und Gewicht der Stichprobe stimmen. Nicht verglichen wurde der Lagerort
  "im Drucker" (Druckername).
- OP-B6: Ob Bambu beim Anmelden selbst einen Code verschickt oder erst auf "Code anfordern": Im Praxistest kamen bei wenigen Versuchen mehrere
  E-Mails an. Seit 0.14.2 wird kein Code automatisch angefordert, sondern nur auf Wunsch (max. 1x pro Minute); im Protokoll des Servers
  stehen bei Fehlern Schritt, Status und Feldnamen (nie Inhalte).
- OP-B2: Anmeldung per Authenticator-App (TFA) ist nicht unterstuetzt (eigener Pfad mit CSRF-Cookie, nicht verifiziert); die App meldet das
  und verweist auf die JSON-Datei.
- OP-B3 ✅ (0.16.0): Automatischer (zeitgesteuerter) Abgleich gibt es seit `R-AUTO` unten (`Settings.bambuAutoSyncMinutes`).
  Kein Schreiben in die Bambu-Cloud bleibt bewusst so (nur Lesen).
- OP-B4 ✅ (0.43.0, teilweise): Die Notiz der Spule aus der Bambu-App wird beim Anlegen uebernommen, siehe R16. Bambu-Farbcodes (interne Filament-Kennungen) werden weiterhin nicht uebernommen
  (kein Feld in FilaPilot, Aufbau nicht verifiziert). Das Feld `note` stammt wie die uebrigen aus der dokumentierten Schnittstelle; ob es in echten Daten gefuellt ist, ist nicht geprueft.
- OP-B5: Die Bedeutung der Status-Werte ausser 0 ist nicht dokumentiert; solche Spulen sind in der Vorschau abgewaehlt, aber waehlbar.

## 1.2 Anforderungen
- **R1** ✅ Import nur mit Rolle Bearbeiter/Besitzer im Lager (Fremde 404, Betrachter 403, anonym 401); Eingaben werden validiert (Region, Konto,
  IDs, Dateigroesse/-format). Test: `tests/security/bambuImport.test.ts`
- **R2** ✅ Eine Import-Sitzung gehoert einem Benutzer und einem Lager (fremde, andere Lager, abgelaufene: 404), wird nach dem Import
  verworfen. Test: `tests/security/bambuImport.test.ts`
- **R3** ✅ Passwort und Token tauchen weder in Antworten noch im Protokoll auf; Fehler nennen nur die Art (falsche Zugangsdaten 400,
  Bot-Schutz 502, TFA nicht unterstuetzt). Test: `tests/security/bambuImport.test.ts`
- **R4** ✅ Import legt fehlende Hersteller/Materialien an, verhindert Doppelimport je Lager und aktualisiert auf Wunsch das Restgewicht;
  gleiche Bambu-IDs in verschiedenen Lagern sind getrennt. Test: `tests/security/bambuImport.test.ts`
- **R5** ✅ Zuordnung von Spulen (Gewicht begrenzt, Ersatzwerte, Farbnamen, kaputte Eintraege gezaehlt). Test: `tests/unit/bambuMapping.test.ts`
- **R6** ✅ Anmeldeversuche sind begrenzt (429 ueber dem Limit). Test: `tests/unit/bambuRateLimit.test.ts`
- **R8** ✅ Code-Schritt: kein automatisches Anfordern, "Code senden" nur auf Wunsch, hoechstens einmal pro Minute und nur fuer die eigene Sitzung;
  der Client wertet HTTP 200 mit leerer Antwort als Erfolg und meldet Fehler mit Schritt/Status. Tests: `tests/security/bambuImport.test.ts`,
  `tests/unit/bambuCloudClient.test.ts`
- **R9** ✅ Verbindung pro Lager (0.14.4): nur der Besitzer merkt/trennt sie (Bearbeiter beim Anmelden mit Merken 403, Bambu wird dann nicht angefragt), Status
  sehen ab Betrachter, Abgleich und Auswahl-Import ab Bearbeiter (Fremde 404, anonym 401); je Lager ein eigenes Konto/Token; das Token liegt nur
  verschluesselt in der Datenbank (`BambuConnection`), nie in Antworten, Protokoll oder Log; nicht entschluesselbar = nicht verbunden; ein abgelehntes
  Token (401) wird geloescht (ab 0.87.4 bleibt der Hinweis "abgelaufen", siehe R31); das Lager loeschen loescht sie mit. Test: `tests/security/bambuConnection.test.ts`
- **R10** ✅ Abgleich ohne Auswahl: neue Spulen (Status 0/ohne) anlegen, Restgewicht aus der Cloud uebernehmen (Verlauf `CLOUD_SYNC`), in der Cloud entfernte
  archivieren (`CLOUD_REMOVED`), Zurueckgekehrte wiederherstellen, von Hand archivierte nie anfassen; bei leerer, unvollstaendiger oder ungewoehnlich
  lueckenhafter Liste wird nichts archiviert. Tests: `tests/security/bambuConnection.test.ts`, `tests/unit/bambuCloudClient.test.ts`
  Praxistest gegen die echte Cloud (2026-11-24, Version 0.42.1, Test-Lager mit gemerkter Verbindung): Ein von Hand geaendertes Restgewicht wird vom Abgleich
  auf den Cloud-Wert zurueckgesetzt ("0 neu, 1 aktualisiert, 0 archiviert, 0 wiederhergestellt"), ein zweiter Abgleich meldet "0 aktualisiert". Der
  Verlauf der Spule zeigt den Eintrag "Restgewicht aus Bambu-Cloud aktualisiert" (123 -> 630, R11). Im Dauerbetrieb des Hauptlagers (gemerkte
  Verbindung, automatischer Abgleich stuendlich) zeigte die Spulen-Seite am 2026-11-24 17:31 einen erfolgreichen automatischen Abgleich ohne Fehler.
  Nicht geprueft: Archivieren und Wiederherstellen gegen die echte Cloud.
- **R7** ✅ Oberflaeche (Assistent, Datei-Weg, Vorschau, Ergebnis): manuell per Browser mit dem Datei-Weg geprueft (2026-09-26); der Weg ueber
  die echte Cloud ist seit 2026-11-23 geprueft (Anzahl, Hersteller, Material, Farbe, Gewicht; siehe OP-B1).
- **R-AUTO**: Ab 0.16.0: `Settings.bambuAutoSyncMinutes` (0 = aus, sonst 60/180/360/720/1440; nur Admin aenderbar, andere Werte 400) steuert den automatischen Abgleich
  aller gemerkten Verbindungen (`services/bambuAutoSync.ts`, Pruefung alle 5 Minuten, nacheinander mit Pause). Faellig = letzter Versuch (auch fehlgeschlagen) laenger als das
  Intervall her; Fehler werden am Lager vermerkt (`lastSyncError`) und nicht sofort wiederholt; nach einem 401 der Cloud gilt die Anmeldung als abgelaufen und wird nicht mehr versucht (R31); das Archivieren hat dieselben Schutzgrenzen wie
  beim manuellen Abgleich. Die Spulen-Seite zeigt Zeit/Art des letzten Abgleichs. Tests: `tests/integration/bambuAutoSync.test.ts`, `tests/security/settings.test.ts`
  Offen (OP-B7): Bei mehreren Instanzen mit demselben Bambu-Konto wuerden beide abgleichen (nicht vorgesehen).
- **R11** ✅ Ab 0.20.1: Import UND Abgleich (manuell wie automatisch) schreiben zusaetzlich zum einen Sammel-Eintrag am Lager
  einen eigenen Verlauf-Eintrag je betroffener Spule (Anlegen, Restgewicht-Aenderung, Archivieren/Wiederherstellen durch die Cloud) -
  so zeigt der Verlauf einer Spule (`GET /spools/:id/history`) auch Cloud-Aenderungen, nicht nur manuelle. Ohne echte Aenderung
  (z.B. erneuter Abgleich mit gleichem Cloud-Stand) entsteht kein Eintrag. Die Eintraege werden erst NACH erfolgreichem Abschluss
  der Transaktion geschrieben (kein verwaister Eintrag bei einem Fehlschlag). Tests: `tests/security/bambuImport.test.ts`,
  `tests/integration/bambuAutoSync.test.ts`
- **R12**: "Verknuepfen statt neu anlegen" (`services/unopenedSpoolMatch.ts::findUnopenedMatch`, auch von
  `spoolmanImportService.ts` genutzt): Eine noch ungeoeffnete, noch nicht extern verknuepfte Spule mit gleichem
  Hersteller/Material und (ab 0.23.1) einer Farbe innerhalb einer kleinen RGB-Toleranz (`MAX_COLOR_DISTANCE_SQUARED`,
  ca. euklidischer Abstand 30 - z.B. von Hand eingetragenes `#FFFFFF` fuer dieselbe Spule, die die Cloud/AMS als
  `#F5F5F0` meldet) wird vorgeschlagen und beim Import/Abgleich automatisch verknuepft statt eine doppelte Spule
  anzulegen. Mehrere Kandidaten innerhalb der Toleranz gelten als mehrdeutig (kein Vorschlag) statt irgendeinen zu
  raten; ohne bekannten Hex-Wert wird gar nicht gesucht.
  Befund (behoben 0.23.1): bis 0.23.0 verlangte der Abgleich einen *exakt* gleichen Hex-Wert, wodurch die oben
  genannte, in der Praxis haeufige Abweichung zu uebersehenen Verknuepfungen und doppelten Spulen fuehrte.
  Test: `tests/unit/unopenedSpoolMatch.test.ts`, `tests/security/bambuImport.test.ts`
- **R13**: Ab 0.25.1: `parseBambuHits()` (Datei-Import, Cloud-Import und automatischer Abgleich) ueberspringt Eintraege
  ganz ohne Materialangabe (weder `filamentName` noch `filamentType`, auch nicht nur Leerzeichen) und zaehlt sie als
  "uebersprungen". Das sind leere Platzhalter in Bambu Studio/Cloud (dort nur mit Hersteller, 0 g); sie landeten
  bisher ueber den Ersatzwert in `mapBambuSpool()` als Material "Filament" im Bestand. Eine solche, schon
  importierte Spule wird beim naechsten Abgleich wie jede aus der Cloud verschwundene Spule archiviert (nicht
  geloescht). Reine Eingabepruefung, keine neue Route. Test: `tests/unit/bambuMapping.test.ts`.
- **R14**: Ab 0.26.1: `nearestColorName()` (`packages/shared/src/colorNames.ts`) waehlt den Farbnamen im CIELAB-Farbraum
  statt im RGB-Raum (Befund, behoben: ein helles Gruen `#61C680` wurde im RGB-Raum dem "Grau" statt dem Gruen
  zugeordnet). Die Namensliste kennt zusaetzlich Hellgruen, Dunkelgruen, Hellblau, Hellgrau, Dunkelgrau, Magenta und
  Dunkelrot sowie kraeftige Stuetzpunkte fuer reine Grundfarben. `mapBambuSpool()` nimmt zuerst den Herstellernamen,
  wenn der Hex-Wert GENAU einer Farbe aus `getColorPresets(Hersteller, Material)` entspricht (z.B. Bambu Lab PLA
  Basic `#00AE42` = "Bambu-Gruen"), sonst den allgemeinen Namen. Bestehende Spulen werden nicht umbenannt. Ab 0.31.0 steht die vollstaendige Shop-Liste
  dahinter (siehe `materials.md` R14): ein weisser PLA-Basic-Import (`#FFFFFF`) heisst jetzt "Jade-Weiss" statt "Weiss";
  die bisherigen Drucker-Farbwerte (z.B. `#00AE42`) bleiben ueber `legacyImportColors.ts` erhalten. Test:
  `tests/unit/bambuMapping.test.ts`, `tests/security/bambuImport.test.ts`.
- **R15**: Ab 0.28.0: Beim ersten Start mit Katalog-Version 5 korrigiert `renameLegacyImportColors()`
  (`services/spoolColorRenameService.ts`, aufgerufen aus `catalogService.ts`) einmalig aeltere Cloud-Importe: nur Spulen
  mit `bambuCloudId`, deren Name genau dem alten RGB-Ergebnis (`legacyNearestColorName`) ihres Farbwerts entspricht, bekommen
  den Namen nach `importColorName()` (R14). Von Hand geaenderte Namen, Spulen ohne Cloud-Bezug und schon richtige Namen
  bleiben unberuehrt; `lastModifiedAt` aendert sich nicht; je Umbenennung ein Protokoll-Eintrag (SYSTEM). Laeuft nur einmal.
  Test: `tests/integration/legacyColorRename.test.ts`, `tests/unit/bambuMapping.test.ts`.
- **R16**: Ab 0.43.0: `note` der Cloud-Spule wird beim ANLEGEN (Import und automatischer Abgleich) in die Notiz der Spule uebernommen (getrimmt, auf 500 Zeichen gekuerzt - eine zu lange Notiz verwirft die Spule nicht).
  Beim Abgleich bestehender Spulen und beim Verknuepfen mit einer vorhandenen ungeoeffneten Spule wird die Notiz nie angefasst - eine Aenderung in Bambu ueberschreibt nie die Notiz in FilaPilot. Die Notiz
  steht im Protokoll-Eintrag "Angelegt". Test: `tests/unit/bambuMapping.test.ts`, `tests/integration/bambuSyncService.test.ts`.

## Diagnose der Feldnamen (ab 0.44.0)
- **R17**: Beim Lesen der Spulenliste protokolliert der Server die Anzahl, die Namen der gelieferten Felder und welche Notiz-artigen Felder Text enthalten - nie Werte (`describeHitFields`). Test: `tests/unit/bambuCloudClient.test.ts`.
- OP-B8 ✅ (0.45.0): Die echte Cloud liefert die Notiz im Feld `note` (Protokoll einer Installation, 2026-11-25). Sie kam nicht an, weil nur neu angelegte Spulen sie bekamen, siehe R18.
- **R18**: Ab 0.45.0 (ersetzt in R16 den Satz, die Notiz bestehender Spulen werde nie angefasst): Beim Abgleich und beim Verknuepfen mit einer ungeoeffneten Spule wird eine LEERE Notiz aus der Cloud gefuellt, eine vorhandene nie ueberschrieben. Nur Spulen desselben Lagers; Protokolleintrag je Spule. Der Import von Hand mit "Restgewicht aktualisieren" laesst Notizen unveraendert.
  Test: `tests/integration/bambuSyncService.test.ts`.

## Rueckfrage bei neuen Spulen (ab 0.52.0)
- **R19**: Ab 0.52.0 (ersetzt in R12 und in `spools.md` R23 das stille Verknuepfen beim Abgleich): Kommt beim Abgleich mit der Bambu-Cloud
  (von Hand oder automatisch) eine NEUE Spule (Status 0, noch keine Spule mit dieser Cloud-ID) und gibt es im selben Lager ungeoeffnete,
  nicht archivierte, noch nicht verknuepfte Spulen mit gleichem Hersteller und Material (`unopenedSpoolMatch.ts::findUnopenedCandidates`:
  Farbe aehnlich (`MAX_ASK_COLOR_DISTANCE_SQUARED`), Spulen ohne bekannte Farbe werden mit angeboten, hoechstens 10, naechste Farbe zuerst,
  `closeColor` = innerhalb `MAX_COLOR_DISTANCE_SQUARED`), dann legt der Abgleich NICHTS an (auch keinen Hersteller und kein Material),
  sondern liefert die Frage in `BambuSyncSummary.pending`. Ohne passende Spule wird wie bisher gleich angelegt. Die Antwort kommt als
  `POST /api/inventories/:id/bambu-import/sync` mit `{ decisions: { <Cloud-ID>: <Spulen-ID> | null } }` (Spulen-ID = verknuepfen, null = neu
  anlegen; EDITOR). Das Ziel wird in der Transaktion erneut geprueft (selbes Lager, ungeoeffnet, nicht verknuepft), sonst wird neu angelegt;
  Antworten zu unbekannten Cloud-IDs werden ignoriert; Body per Zod (UUID, hoechstens 200 Eintraege, sonst 400). Die Zahl wartender Spulen
  steht in `BambuConnection.pendingSpoolCount` (`BambuConnectionInfo.pendingSpools`); sie erscheint auf dem Dashboard unter "Braucht
  Aufmerksamkeit" (Rang nach abgelaufenem Token und Abgleichfehler) und als Hinweis mit "Jetzt zuordnen" auf der Spulen-Seite. Der Dialog
  (`BambuSyncQuestionsModal`) waehlt vor (ab 0.53.0, `packages/shared/src/spoolDuplicates.ts`): passen Spulen mit gleicher Farbe und EINEM
  Farbnamen, ist die aelteste noch freie vorgewaehlt (jede Spule nur fuer eine Frage, sonst gesperrt); passen verschieden benannte Farben,
  ist nichts vorgewaehlt und "Uebernehmen" gesperrt; ohne Spule mit gleicher Farbe "neu anlegen". Je Spule stehen Kaufdatum, Preis und
  Lagerort dabei. "Spaeter entscheiden" und
  ESC legen nichts an, die Frage kommt beim naechsten Abgleich wieder. Der Import mit Auswahl (R12) fragt wie bisher in seiner Vorschau.
  Befund (2026-12-02, behoben in 0.52.0): Der Abgleich legte neue Cloud-Spulen ohne Rueckfrage an (kein oder mehrdeutiger Treffer) oder
  verknuepfte still (ein Treffer), obwohl gewuenscht war, dass zumindest gefragt wird.
  Test: `tests/integration/bambuSyncQuestions.test.ts`, `tests/security/bambuSyncDecisions.test.ts`, `tests/unit/unopenedSpoolMatch.test.ts`,
  `tests/integration/bambuSyncService.test.ts`, Frontend: `tests/unit/bambuSyncQuestionsModal.test.tsx`, `tests/unit/dashboardSignals.test.ts`.
- **R20**: Ab 0.54.0: Eine aus der Bambu-Cloud neu angelegte Spule bekommt die Standardwerte: Leergewicht des Herstellers, als Lagerort den
  Druckernamen, wenn sie im Drucker steckt, sonst den Standard-Lagerort des Lagers, und als Kaufpreis den zuletzt eingetragenen Preis
  desselben Herstellers und Materials, sonst den Richtpreis des Materials (mit Spule, sonst Nachfuellung); Unbekanntes bleibt leer.
  Vorhandene Spulen aendert der Abgleich dadurch nicht.
  Test: `tests/integration/spoolDefaults.test.ts`
- **R21**: Beim Lesen der Spulenliste protokolliert der Server (Stufe Warnung) jede Spule, deren Farbe nicht als `#RRGGBB` bzw. `#RRGGBBAA`
  gelesen werden kann (fehlend, leer oder anderes Format), mit Kennung, Name und Rohwert der Farbe, hoechstens 20 je Lauf (`describeHitFields`,
  `unreadableColors`). Diese Spulen bekommen den Farbnamen "Unbekannt" (Befund 2026-12-06: PLA Matte "Kohlschwarz" aus Bambu Studio, im
  Shop "Anthrazit", Code 11101, kam als `000000FF` ohne Raute an und galt deshalb als nicht lesbar, siehe R22). Werte werden vor dem
  Protokollieren bereinigt (nur Buchstaben, Ziffern und `# . _ + -`, begrenzte Laenge), damit die Cloud das Protokoll nicht verfaelschen kann.
  Die uebrigen Felder bleiben ohne Werte (R17). Test: `tests/unit/bambuCloudClient.test.ts`.
- **R22**: Ab 0.57.1: Farbwerte werden mit oder ohne vorangestellte Raute gelesen (`normalizeHexColor`: `RRGGBB` oder `RRGGBBAA`, auch `000000FF`).
  Die Bambu-Cloud liefert die Farbe einer Spule teils ohne Raute; vorher bekam sie dadurch den Farbnamen "Unbekannt". Weiterhin nicht lesbar:
  falsche Laenge, Nicht-Hex-Zeichen, leer. Test: `tests/unit/bambuMapping.test.ts`, `tests/unit/bambuCloudClient.test.ts`.
- **R23**: Ab 0.59.0: Eine neue, angebrochene Cloud-Spule (Restgewicht kleiner als das Ursprungsgewicht) wird bei der Rueckfrage (Abschnitt "Rueckfrage bei neuen Spulen") zusaetzlich mit
  archivierten Spulen verglichen, die wegen "in der Cloud geloescht" archiviert wurden (`archiveReason = CLOUD_REMOVED`; gleiches Lager, Hersteller, Material, aehnliche
  Farbe; `archivedSpoolRestore.ts::findArchivedCloudCandidates`). Eine volle Cloud-Spule bekommt keine solchen Kandidaten (das ist eine neue, ungeoeffnete Spule).
  Wird eine archivierte Spule gewaehlt, wird sie zurueckgeholt (`restoreArchivedSpool`): neue Cloud-ID, nicht mehr archiviert, Restgewicht aus der Cloud, Verlauf
  bleibt, `summary.restored` zaehlt sie. Nichts wird vorgewaehlt. Serverseitig erzwungen: nur Spulen des eigenen Lagers, nur `CLOUD_REMOVED` (von Hand archivierte
  nie), nur mit alter Cloud-ID; sonst wird neu angelegt. Grenze: loescht und ersetzt jemand die Spule innerhalb eines einzigen Abgleichs, wird die neue angelegt
  (die alte ist dann noch nicht archiviert). Test: `tests/integration/bambuSyncQuestions.test.ts`, `tests/security/bambuSyncDecisions.test.ts`,
  `packages/frontend/tests/unit/bambuSyncQuestionsModal.test.tsx`.
- **R24**: Ab 0.73.0 (Befund 2026-12-17: Spulen aus Importen zwischen 0.26.1 und 0.30.x hiessen "Grau"/"Hellgruen" statt Nardo-Grau/Grasgruen, weil die einmalige
  Korrektur aus 0.28.0 vor der vollstaendigen Shop-Liste lief und nur das alte RGB-Ergebnis kannte): `renameLegacyImportColors()` laeuft bei jeder neuen
  Katalog-Version (jetzt 7) und benennt Cloud-Spulen (`bambuCloudId`) um, deren Name genau dem allgemeinen Namen ihres Farbwerts entspricht (`nearestColorName` oder
  das alte RGB-Ergebnis) und deren Farbwert genau einer Shop-Farbe des Herstellers und Materials entspricht. Von Hand vergebene Namen, Spulen ohne Cloud-Bezug und
  Farbwerte ohne genauen Treffer bleiben unberuehrt; `lastModifiedAt` aendert sich nicht; je Umbenennung ein Protokoll-Eintrag (SYSTEM). Test: `tests/integration/catalogColorRename.test.ts`
- **R25**: Ab 0.78.0 (ergaenzt R19; Befund 2026-12-24: die Rueckfrage erschien nur nach "Aus Cloud aktualisieren", nicht nach dem automatischen Abgleich): Die
  Spulen-Seite oeffnet die Rueckfrage von selbst, sobald `pendingSpools > 0` ist und das Konto Spulen bearbeiten darf. Dazu startet sie denselben Abgleich wie
  "Jetzt zuordnen" (zaehlt als Abgleich von Hand). Eine sichtbare Seite fragt den Verbindungsstand jede Minute und bei Rueckkehr in den Vordergrund ab und
  laedt nach einem neuen Abgleich die Liste nach. Je Lager und Seitenaufruf wird nur einmal gefragt, erneut erst, wenn die Zahl der wartenden Spulen steigt
  (auch nach einem fehlgeschlagenen Abgleich kein Wiederholen im Takt); solange ein anderes Fenster offen ist, wartet die Rueckfrage. Keine neue Route, die
  Rechte bleiben serverseitig (Abgleich nur EDITOR). Test: `packages/frontend/tests/unit/pendingSpoolPrompt.test.ts`.
- **R26**: Ab 0.83.1 (Befund 2026-12-27: die Cloud meldet "ASA-Aero", die Stammdaten fuehren "ASA Aero"; es entstanden ein zweites Material mit
  Standard-Temperaturen und eine zweite Spule, die auch "Bestand aufraeumen" nicht zeigte): Materialnamen werden ohne Ruecksicht auf Gross-/Kleinschreibung,
  Leerzeichen, Binde- und Unterstriche verglichen (Cloud-Abgleich, Import-Vorschau, Spoolman), mitgelieferte Namen haben Vorrang. Beim Start werden
  Schreibvarianten mitgelieferter Materialien desselben Herstellers zusammengelegt (Spulen und Wuensche wandern mit, Protokoll-Eintrag SYSTEM); selbst
  angelegte Materialien bleiben. Ist das Material ganz unbekannt, wird nach ungeoeffneten Spulen des Herstellers mit fast gleicher Farbe und derselben Art
  gefragt (nur eigene bzw. geteilte Lager). Tests: `tests/integration/materialSpelling.test.ts`, `tests/unit/materialNames.test.ts`.
- **R27**: Ab 0.84.0 (ersetzt in R19 "ohne passende Spule wird gleich angelegt" sowie die Auswahl der Kandidaten in R19/R23/R26; Vorgabe des Benutzers
  2026-12-27: eine neue Spule, die nicht vorher im Bestand lag, ist die Ausnahme). Erkennung an einer Stelle (`spoolRecognition.ts`, Abgleich und Import):
  (a) Vorschlaege: nicht verbundene, nicht archivierte Spulen des Herstellers mit gleichem Materialnamen (eigenes oder allgemeines Material) und gleicher
  Farbe (Farbwert oder Farbname), auch wenn sie schon als geoeffnet gelten; dazu ungeoeffnete mit aehnlicher Farbe oder gleicher Art. (b) Jede weitere
  unbenutzte Spule (ungeoeffnet oder noch voll) ist waehlbar. (c) Solange (a) oder (b) nicht leer ist, legt der Abgleich nie ohne Antwort an.
  (d) Vorausgewaehlt wird nur ein sicherer Treffer; "neu anlegen" nur, wenn es nichts zu waehlen gibt. (e) Eine inzwischen ungueltige Wahl legt nichts
  an (Abgleich: erneute Frage, Import: uebersprungen). (f) Cloud-Eintraege, die dabei verschwunden sind, werden bei angebrochenen Spulen als
  "wiederherstellen" angeboten. (g) Verschobene Spulen und Lager mit gemeinsamem Drucker: eine Cloud-ID wird nicht zweimal angelegt; fremde Lager
  beeinflussen nichts. (h) Abgleich und Import laufen nacheinander. (i) "Bestand aufraeumen" bietet auch als geoeffnet markierte, noch volle Spulen an
  und vergleicht Materialien nach dem Namen. (j) Import-Vorschau: je Zeile Auswahl statt Haekchen. Threat-Model: eingeloggte Benutzer duerfen nur Spulen
  ihrer Lager verknuepfen (serverseitig je Antwort geprueft: Lager, nicht archiviert, nicht verbunden); Vorschlaege nennen nie Spulen fremder Lager.
  Tests: `tests/integration/spoolRecognition.test.ts`, `tests/unit/spoolRecognition.test.ts`, `tests/security/bambuSyncDecisions.test.ts`,
  `tests/security/bambuImport.test.ts`, `tests/security/spoolCleanup.test.ts`, `packages/frontend/tests/unit/bambuSyncQuestionsModal.test.tsx`,
  `packages/frontend/tests/unit/importLinks.test.tsx`; Dialog im Browser (Desktop und Handy-Breite) geprueft.
- **R28**: Ab 0.85.1: Farbwerte mit Deckkraft 0 (`00000000`, so meldet Bambu durchsichtiges Filament) werden als Hellgrau `#E0E0E0` mit dem
  Herstellernamen der durchsichtigen Farbe bzw. "Transparent" gelesen - beim Cloud-Abgleich und -Import, beim Spoolman-Import und in den
  AMS-Faechern (leeres Fach ohne Material: keine Farbe). Der Abgleich berichtigt fruehere Importe nur, wenn Farbwert und Name noch genau dem
  damaligen Ergebnis entsprechen. Tests: `tests/unit/bambuMapping.test.ts`, `tests/unit/bambuConnector.test.ts`,
  `tests/integration/bambuSyncService.test.ts`.
- **R29**: Ab 0.87.2 (Befund 2027-01-01: "Bambu hat unerwartet geantwortet ... HTTP 401"): Lehnt die Cloud eine Anfrage mit gemerktem Token mit 401 ab,
  gilt die Anmeldung auch bei leerer oder nicht lesbarer Antwort als abgelaufen (Folgen siehe R31). Ein 401 beim Anmelden
  selbst bleibt "Zugangsdaten pruefen". Test: `tests/unit/bambuCloudClient.test.ts`
- **R30**: Ab 0.87.2: Besteht eine gemerkte Verbindung, entfaellt auf der Spulen-Seite der Knopf "Aus Bambu-Cloud importieren"; denselben Dialog
  (neu anmelden, trennen, Spulen auswaehlen) oeffnet "Verbindung verwalten" in der Statuszeile. "Aus Spoolman importieren" steht als Link bei den
  Exporten. Beides nur fuer Konten, die importieren duerfen (Bearbeiter/Besitzer, eigenes Lager); die Routen sind unveraendert.
  Tests: `packages/frontend/tests/unit/spoolPageHeader.test.tsx`, `packages/frontend/tests/unit/bambuSyncQuestionsModal.test.tsx`
- **R31**: Ab 0.87.4: Lehnt Bambu die gemerkte Anmeldung ab, wird das Token sofort geloescht, die Zeile bleibt mit `rejectedAt` (neue Spalte, optional).
  Die Spulen-Seite sagt, dass die Anmeldung abgelaufen ist, und bietet dem Besitzer "Neu anmelden" an (anderen: der Besitzer muss sich neu
  anmelden); im Anmelde-Dialog kann der Besitzer die Verbindung entfernen. Dashboard: "Anmeldung abgelaufen". Bis zum neuen Anmelden: kein
  automatischer Abgleich, Abgleich und Auswahl-Import 400, Cloud-Drucker melden "Anmeldung abgelehnt". Threat-Model: Ohne Besitzerrecht darf
  niemand die abgelaufene Verbindung weiterbenutzen, ersetzen oder entfernen (Bearbeiter 403, Fremde 404), und es bleibt kein Token gespeichert.
  Tests: `tests/security/bambuConnection.test.ts`, `tests/integration/bambuAutoSync.test.ts`, `tests/security/printerCloudMode.test.ts`,
  `packages/frontend/tests/unit/bambuSyncQuestionsModal.test.tsx`, `packages/frontend/tests/unit/bambuLoginStep.test.tsx`,
  `packages/frontend/tests/unit/dashboardSignals.test.ts`
