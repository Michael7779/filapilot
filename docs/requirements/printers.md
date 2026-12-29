# Drucker / Bambu-Sync

## 1.0 Ist-Stand
- `Printer` (Name, IP, Seriennummer, Access-Code, Sync-Modus LIVE/PERIODIC, Sync-Intervall) -
  CRUD ueber `packages/backend/src/routes/printers.ts`.
  Quelle: `packages/backend/prisma/schema.prisma`
- **Seit 0.13.0 gehoert jeder Drucker fest zu einem Lager**: Lesen (Liste, Status) braucht `VIEWER`, Anlegen/Aendern/Loeschen `OWNER`
  des Lagers oder Admin (nicht mehr nur Admin); der Live-Status geht nur an Mitglieder des Lagers. Der Absatz zum SCOPE unten
  beschreibt den Stand davor.
- **SCOPE bewusst gemischt**: Lesen (Liste + Live-Status) ist `SCOPE: user` (jeder eingeloggte
  Nutzer soll den AMS-/Druck-Status sehen), Anlegen/Aendern/Loeschen ist `SCOPE: global`
  (ADMIN-only), weil der Access-Code faktisch das Passwort des Druckers ist.
- `accessCode` geht NIE in einer API-Antwort raus - eigener `PrinterPublic`-Typ ohne dieses Feld
  in `@filapilot/shared`, `toPublicPrinter()`-Mapper in `packages/backend/src/lib/mappers.ts`.
- Laufzeit-Verbindungsverwaltung: `packages/backend/src/services/printerRuntime.ts` haelt pro
  Drucker die aktive MQTT-Verbindung (`bambuConnector.ts`) und den zuletzt bekannten Status
  In-Memory. Bei Serverstart werden alle gespeicherten Drucker automatisch verbunden
  (`connectAllPrinters()` in `server.ts`); bei Anlegen/Aendern eines Druckers wird sofort neu
  verbunden, bei Loeschen sauber getrennt.
- **Sync-Modus-Unterschied**: LIVE broadcastet jede MQTT-Nachricht sofort per Socket.IO
  (`printer:status`-Event). PERIODIC haelt die MQTT-Verbindung genauso staendig offen (ein
  Bambu-Drucker hat nur diesen einen Status-Kanal), broadcastet den zwischengespeicherten Status
  aber nur alle `syncIntervalSeconds`.
- Frontend: `packages/frontend/src/pages/PrintersPage.tsx` - Drucker-Karten mit Live-Status
  (`packages/frontend/src/lib/socket.ts`), Admin-Formular zum Anlegen, ausklappbare
  MQTT-Einrichtungsanleitung (LAN-Modus aktivieren, Access-Code + Seriennummer finden).

- **Socket.IO-Absicherung** (`socket.ts`): Beim Verbindungsaufbau wird das Session-Cookie geprueft (gueltig, nicht
  abgelaufen, kein offener Pflicht-Passwortwechsel), sonst wird die Verbindung abgelehnt (`UNAUTHORIZED`). Jede
  Minute werden bestehende Verbindungen erneut geprueft, damit Abmelden/Widerruf sie beendet.

## 1.1 Offene Punkte
- OP-P1 ✅ (0.17.0): AMS-Fach-Parsing (`bambuConnector.ts::parseAmsSlots`) liest `ams.ams[0].tray[]` (Material,
  Farbe, Restprozent) und `vt_tray` (externe Spule, Slot 254). Die Feld-Namen stammen aus oeffentlich dokumentiertem
  Reverse-Engineering des Bambu-Reports, nicht von einem echten Drucker verifiziert - muss nach dem Update geprueft
  werden. Mehrere AMS-Einheiten: siehe OP-P7 / R9.
- OP-P2 ✅ (0.17.0): Zuordnung Spule ↔ AMS-Slot ueber `GET/PUT /api/printers/:id/ams-slots(/:slotIndex)`, siehe R6.
- OP-P4 ✅ (0.17.0): `PrintJob.printer`/`PrintJob.spool` loeschen jetzt kaskadierend (wie `SpoolWeightLog`) - kein
  Datenbank-Fehler mehr beim Loeschen eines Druckers/einer Spule mit Auftrags-Verlauf.
- OP-P5: Der AMS-Fuellstand-Prozentwert bezieht sich auf das Gewicht, das der Drucker/Bambu Studio fuer die Spule
  kennt - nicht zwingend das in FilaPilot hinterlegte Ursprungsgewicht. Die automatische Gramm-Berechnung ist deshalb
  eine Naeherung.
- OP-P6 ✅ (0.21.3): Der Zwischenstand liegt jetzt auch in der Datenbank (`Printer.lastKnownPrintState`/
  `activeJobName`/`activeJobStartedAt`), nicht mehr nur im Arbeitsspeicher - ein Serverneustart mitten im Druck
  verliert die Kalibrierung nicht mehr. Siehe R7.
- OP-P7 ✅ (0.43.0): Mehrere AMS-Einheiten in Reihe werden unterschieden, siehe R9. Wie die uebrige AMS-Auswertung (OP-P1) noch nicht an einem echten Drucker mit mehreren AMS geprueft;
  AMS HT (eigene Kennung ab 128) wird bewusst nicht ausgewertet, weil sein Aufbau nicht verifiziert ist.

## 1.2 Anforderungen
- **R1**: Jeder eingeloggte Nutzer kann die Drucker-Liste und den Live-Status lesen, aber nie den
  `accessCode`. Test: `packages/backend/tests/security/printers.test.ts`
- **R2**: Nur `ADMIN` darf Drucker anlegen, aendern oder loeschen.
  Test: `packages/backend/tests/security/printers.test.ts`
- **R3**: Anonyme Requests werden auf allen Drucker-Routen mit 401 abgelehnt.
  Test: `packages/backend/tests/security/printers.test.ts`
- **R4**: Der Socket.IO-Endpunkt nimmt nur Verbindungen mit gueltiger Sitzung an (kein Cookie, unbekanntes Token,
  offener Passwortwechsel -> abgelehnt). Test: `tests/realtime/socketAuth.test.ts`
- **R5**: Ab 0.13.0: Drucker-Rechte im Lager (Fremde 404, Betrachter/Bearbeiter 403 beim Schreiben, Besitzer und Admin duerfen),
  der accessCode verlaesst den Server nie, das Lager eines Druckers laesst sich nicht aendern. Test: `tests/security/printers.test.ts`

## 1.3 Automatischer Verbrauch pro Druck und Kosten (ab 0.17.0)
- **R6**: `GET /api/printers/:id/ams-slots` (VIEWER) zeigt je Slot (0-3, plus 254 = externe Spule) die Rohangaben des Druckers
  (Material, Farbe, Fuellstand) und die zugeordnete Spule; `PUT /api/printers/:id/ams-slots/:slotIndex` (EDITOR) ordnet zu
  oder loest (`spoolId: null`). Die Spule muss serverseitig geprueft im selben Lager wie der Drucker liegen (sonst 400),
  darf nicht archiviert sein (400); Fremde 404, Betrachter 403, anonym 401, ungueltiger Slot 400.
  Test: `tests/security/amsSlots.test.ts`
- **R7** (ab 0.46.0 nur noch fuer lokale Drucker, Cloud-Drucker siehe R19): `services/printJobTracker.ts` bucht bei jedem MQTT-Status eines Druckers (unabhaengig vom Sync-Modus)
  automatisch Verbrauch: Beginnt ein Druck (Status laeuft/pausiert), wird je zugeordnetem Slot mit bekanntem
  Fuellstand ein Kalibrierungspunkt gesetzt; endet er (fertig/fehlgeschlagen/Leerlauf), wird die Differenz in Gramm
  gebucht (`SpoolWeightLog`, Quelle `PRINT`), ein `PrintJob` mit Kosten (Momentaufnahme des Kaufpreises) und
  Erfolg/Misserfolg angelegt, und die Kalibrierung aufgefrischt. Pause/Fortsetzen beendet keinen Auftrag. Ohne
  Zuordnung, ohne bekannten Fuellstand oder wenn die Spule inzwischen in einem anderen Lager liegt, wird nichts
  gebucht. Ein Fehler hier darf die Status-Anzeige nie stoeren (nur geloggt).
  Ab 0.21.3: Zustand (letzter Status, laufender Auftrag) wird zusaetzlich am Drucker gespeichert, nicht mehr nur im
  Arbeitsspeicher gehalten - bei jeder tatsaechlichen Aenderung geschrieben (nicht bei jedem gleichbleibenden Status),
  und beim ersten Status je Drucker aus der DB zurueckgelesen. Ein Serverneustart mitten im Druck erkennt den Auftrag
  dadurch weiterhin als laufend, statt ihn faelschlich neu zu beginnen und die bisherige Kalibrierung zu verwerfen.
  Tests: `tests/unit/printJobTracker.test.ts` (reine Logik), `tests/integration/printJobTracker.test.ts` (mit DB,
  inkl. simuliertem Neustart)
- **R8**: `GET /api/print-jobs?inventoryId=<uuid|all>&printerId=&spoolId=&limit=&cursor=` (VIEWER, cursor-basierte
  Seiten à max. 50) zeigt den Auftrags-Verlauf mit Anzeigenamen; "all" nur eigene Lager, ein fremder Drucker/Spule-Filter
  404. Auf der Statistik-Seite als "Letzte Druckaufträge" (`PrintJobHistory.tsx`) und in den Drucker-Einstellungen als
  AMS-Zuordnung (`AmsSlotsPanel.tsx`). Test: `tests/security/printJobs.test.ts`
- **R9**: Ab 0.43.0: `parseAmsSlots` liest alle AMS-Einheiten (`ams.ams[]`, Einheit 0-3 laut `id`, ohne `id` zaehlt die Position). Slot-Index = Einheit * 4 + Kammer (0-15), die externe
  Spule bleibt 254; die erste Einheit behaelt die Indizes 0-3, bestehende Zuordnungen bleiben gueltig. `isValidAmsSlotIndex` (shared) gilt fuer Live-Status und `PUT /api/printers/:id/ams-slots/:slotIndex`
  (0-15 oder 254, sonst 400; Rechte unveraendert: EDITOR, Fremder 404, Betrachter 403). `AmsSlotsPanel` zeigt die erste Einheit immer, weitere sobald gemeldet oder zugeordnet, bei mehr als einer
  Einheit mit "AMS n - Slot m" (`lib/amsUnits.ts`). Test: `tests/unit/bambuConnector.test.ts`, `tests/security/amsSlots.test.ts`, `packages/frontend/tests/unit/amsUnits.test.ts`.

## 1.4 Verbindung ueber die Bambu Cloud (ab 0.44.0)
Threat-Model: (1) Missbrauch koennte ein eingeloggter Benutzer ohne Besitzer-Recht versuchen, um mit der gemerkten Bambu-Anmeldung eines Lagers Drucker auszulesen. (2) Serverseitig erzwungen: Anlegen/Aendern nur als OWNER des Lagers, genutzt wird nur die Bambu-Verbindung des Lagers, in dem der Drucker liegt, Broker und Adressen sind fest je Region, das Token verlaesst den Server nie. (3) Negativ-Tests: `tests/security/printerCloudMode.test.ts`.

- **R10**: Ein Drucker hat eine Verbindungsart `connectionMode` (`LOCAL`, Standard ohne Angabe, oder `CLOUD`). `LOCAL` braucht IP-Adresse und Access-Code, `CLOUD` darf beides nicht haben (400). Beim Aendern auf `CLOUD` werden gespeicherte Werte geleert, zurueck auf `LOCAL` sind beide neu anzugeben.
  Test: `tests/security/printerCloudMode.test.ts`.
- **R11**: Bei `CLOUD` kommt der Status ueber den MQTT-Broker der Bambu Cloud (`us.mqtt.bambulab.com` bzw. `cn.mqtt.bambulab.com`, Port 8883, Benutzer `u_<uid>`, Passwort = gemerktes Token, `bambuCloudConnector.ts`). Fehlt die gemerkte Verbindung, meldet der Status `issue: cloud_no_account`; lehnt die Cloud das Token ab, `issue: cloud_rejected` (kein Dauer-Neuversuch). Nach neuer Anmeldung, Trennen oder abgelaufenem Token verbinden die Cloud-Drucker des Lagers neu. Ist die Cloud nur nicht erreichbar, folgt nach 60 Sekunden ein neuer Versuch.
  Test: `tests/unit/bambuReportStream.test.ts`, `tests/unit/bambuCloudClient.test.ts`, `tests/security/printerCloudMode.test.ts`.
- **R12**: Lokal und Cloud fordern nach dem Verbinden den vollen Stand an (`pushall`) und fuehren Teil-Reports mit dem letzten Stand zusammen (`bambuReportStream.ts`), damit ein Teil-Report die AMS-Anzeige nicht leert.
  Test: `tests/unit/bambuReportStream.test.ts`.
- **R13**: Besitzer aendern die Verbindungsart eines vorhandenen Druckers in der Oberflaeche (`PrinterConnectionModal.tsx`, `PATCH /api/printers/:id`). Der Access-Code wird nie angezeigt; bleibt das Feld bei einem lokalen Drucker leer, behaelt der Server ihn. Rechte und Pruefung wie R10.
  Test: `tests/security/printerCloudMode.test.ts`.
- **R14**: Ab 0.45.0: `AmsSlotsPanel` zeigt je Fach das vom Drucker gemeldete Material mit Farbpunkt (`ReportedFilament.tsx`). Test: `packages/frontend/tests/unit/reportedFilament.test.tsx`.
- **R15**: Ab 0.45.0: Meldet die externe Spule `remain: 0`, gilt der Fuellstand als unbekannt (kein Chip-Leser). Test: `tests/unit/bambuReportStream.test.ts`.
- **R16**: Ab 0.45.0: Nach jedem Cloud-Abgleich eines Lagers (von Hand oder Zeitplan) ordnet `amsAutoAssign.ts` Spulen den AMS-Faechern zu: Cloud-Angaben `devId` = Seriennummer eines Druckers des Lagers, `amsId` 0-3 mit `slotId` 0-3 (bzw. 254/255 = extern), `inPrinter`. Nur wenn der Drucker live in diesem Fach dasselbe Material und eine passende Farbe meldet; nie ueber eine von Hand gewaehlte Spule (`autoAssigned=false`), dieselbe Spule nie doppelt; bei mehreren Kandidaten keine Aenderung. Ab 0.79.0 auch waehrend eines Drucks (auch pausiert), aber nur in Faechern, die leer sind oder deren Spule dem Drucker in Materialart oder Farbe widerspricht - eine bestaetigte Zuordnung bleibt stehen (bis 0.78.0 wurde waehrend eines Drucks gar nichts geaendert). Automatische Zuordnungen folgen der Cloud (ersetzen/leeren). "Keine Spule" gibt das Fach an die Automatik zurueck.
  Test: `tests/integration/amsAutoAssign.test.ts`.
- **R17**: Ab 0.45.1: Die Drucker-Seite aktualisiert sich ohne Neuladen. (a) Material, Farbe und Fuellstand der AMS-Faecher folgen dem Live-Status (`printer:status`, `mergeLiveSlots.ts`); bei `PERIODIC` im eingestellten Takt. (b) Aendert sich die Zuordnung eines Lagers (von Hand oder automatisch), geht `ams:changed` mit nur der Lager-ID an dessen Raum, die Seite laedt die Faecher neu; abgelehnte Aenderungen loesen nichts aus. (c) Reisst die MQTT-Verbindung ab oder gibt es einen Grund (`cloud_no_account`, `cloud_rejected`), geht sofort ein Status "getrennt" raus - ohne Verbrauchsbuchung. (d) Nach einer (Wieder-)Verbindung fragt die Seite den Stand neu ab; eine vom Server getrennte Live-Verbindung wird neu aufgebaut.
  Test: `tests/realtime/printerLiveUpdates.test.ts`, `tests/security/amsChangedEvent.test.ts`, `tests/unit/bambuReportStream.test.ts`, `packages/frontend/tests/unit/mergeLiveSlots.test.ts`, `packages/frontend/tests/unit/socketReconnect.test.ts`.
- OP-P9 (teilweise ✅, 2026-11-27): An einem echten P1S zaehlt die Cloud `amsId`/`slotId` ab 0 (AMS 0, Faecher 0-3); alle vier Faecher wurden richtig und automatisch zugeordnet. Die externe Spule meldete die Cloud nicht als `inPrinter`; die Zaehlweise weiterer AMS-Einheiten und der externen Spule ist unbestaetigt. Zwischen Spulenwechsel und naechstem Abgleich ist die Zuordnung veraltet.
- OP-P10 ✅ (0.46.0): Doppelte Buchung bei Cloud-Spulen ist ausgeschlossen - Cloud-Drucker buchen nicht mehr aus den AMS-Prozenten, und bei Cloud-Spulen zieht die Druckhistorie nichts ab (R19).
- **Befund OP-P11 (2026-11-28, behoben in 0.46.0, am echten Geraet bestaetigt am 2026-11-28)**: An einem echten P1S ueber die Cloud wurde ein Druck (27.11.) nicht als Druckauftrag erfasst (R7): kein `PrintJob`, kein Fehler im Protokoll, die Kalibrierwerte der Faecher (31/57/66/61 %) entsprachen den waehrend des Drucks angezeigten (30/57/66/61 %). Wahrscheinliche Ursache: der AMS-Fuellstand ist zu grob/schwankend und sinkt waehrend des Drucks nicht. Loesung: Druckhistorie der Bambu-Cloud (R19). Diese liefert je Druck und Fach Gramm; verglichen mit Bambu Studio heisst status 2 "Erfolg" und status 1 "Drucken" - auch fuer nie gestartete Auftraege, die dauerhaft so stehen bleiben.
- **R18** (nur 0.45.2, mit 0.46.0 entfernt): Voruebergehende Diagnose der Druckhistorie zu OP-P11.

Threat-Model zu R19-R20: (1) Eingeloggte Benutzer koennten Buchungen wiederholt ausloesen, und falsche oder alte Eintraege der Cloud koennten Verbrauch doppelt oder auf fremde Spulen buchen. (2) Serverseitig erzwungen: Abfrage nur mit der Anmeldung des Lagers (nach Druckende oder beim Abgleich von Hand ab EDITOR), nur Drucker und Spulen dieses Lagers, nur Erfolge nach `Printer.historyFrom`, je Auftrag und Fach hoechstens einmal. (3) Negativ-Tests: `tests/security/printHistoryScope.test.ts`.

- **R19**: Ab 0.46.0: Fuer Cloud-Drucker entstehen Druckauftraege aus der Druckhistorie der Bambu-Cloud (`printHistory.ts`, inoffiziell `/v1/user-service/my/tasks`, die letzten 20): 1 und 10 Minuten nach einem Druckende und beim Abgleich von Hand, nie im Zeitplan. Nur Erfolge (status 2), die nach `Printer.historyFrom` endeten; je Fach (amsId/slotId, Gramm gerundet) ein Auftrag mit Name, Kosten aus dem Kaufpreis und Protokolleintrag. Die im Fach zugeordnete Spule muss im Lager des Druckers liegen und in Material-Typ und Farbe passen, sonst wird nichts gebucht (ein spaeterer Abgleich holt es nach, solange der Druck in der Historie steht). Ab 0.51.1: Ist das Fach leer oder steckt dort eine andere Spule, gilt eine eindeutig passende Spule (Material und bekannte Farbe) aus einem anderen Fach desselben Druckers und Lagers; bei mehreren Treffern oder unbekannter Farbe wird nichts gebucht. Spulen mit Cloud-Verknuepfung: kein Abzug; andere: Abzug mit Gewichtsverlauf `PRINT`. Nie doppelt (`PrintJob.cloudTaskKey`, je Lager nacheinander). Ohne Cloud-Drucker oder gemerkte Verbindung keine Anfrage; Fehler stoeren Abgleich und Status nicht.
  Befund (2026-12-02, behoben in 0.51.1): Drucke mit einer Spule, die zum Druckzeitpunkt noch nicht erfasst war (Fach A4 ohne Spule), fehlten dauerhaft in "Letzte Drucke", weil der Abgleich nur das aktuell im selben Fach zugeordnete Spulen pruefte.
  Test: `tests/unit/printHistoryParser.test.ts`, `tests/integration/printHistory.test.ts`, `tests/integration/printJobTracker.test.ts`, `tests/integration/bambuAutoSync.test.ts`, `tests/security/printHistoryScope.test.ts`.
- **R20**: Ab 0.46.0: `Printer.historyFrom` ist der Zeitpunkt des Anlegens (bei vorhandenen Druckern: des Updates) und wird beim Verschieben in ein anderes Lager sowie bei geaenderter Verbindungsart oder Seriennummer neu gesetzt; ein Client kann es nicht setzen. `cloudTaskKey` verlaesst den Server nicht.
  Test: `tests/security/printHistoryScope.test.ts`.
- OP-P12 ✅ (2026-11-28): An einem echten P1S erschien ein Druck mit Name, Drucker, Spule und Gramm in der Statistik (Zeit- und Farbangaben der Historie werden also gelesen). Er erschien von selbst, ohne Abgleich von Hand. Die Protokollzeile "Druckhistorie: ausgewertet" nennt die Gruende fuer Ausgelassenes in Anzahlen. Drucke ohne AMS-Angabe und abgebrochene Drucke werden nicht als Auftrag erfasst; ihr Verbrauch steckt bei Cloud-Spulen im Restgewicht.
- OP-P8 (teilweise ✅, 2026-11-25): An einem echten P1S ueber die Bambu Cloud verbunden, Fuellstaende der vier AMS-Faecher kamen an. Material/Farbe in der Anzeige stimmten am 2026-11-27 mit dem Geraet ueberein. Die Erfassung nach einem echten Druck ist seit 2026-11-28 bestaetigt (OP-P12). Noch offen: Verhalten bei abgelaufenem Token; die China-Adresse des Brokers ist nicht belegt.

## 1.5 Druckauftraege auf der Drucker-Seite (ab 0.47.0)

Threat-Model: (1) Eingeloggte Benutzer ohne Zugriff koennten Druckauftraege fremder Drucker lesen oder Meldungen darueber empfangen. (2) Serverseitig erzwungen: Gelesen wird nur ueber die gepruefte Route `GET /api/print-jobs` (mindestens VIEWER, fremder Drucker 404); die Meldung "printjobs:changed" traegt nur die Lager-ID und geht nur an dieses Lager. (3) Negativ-Tests: `tests/security/printJobs.test.ts`, `tests/security/printJobsChangedEvent.test.ts`.

- **R21**: Jede Drucker-Karte zeigt den laufenden Druck aus dem Live-Status: Name, Fortschritt, Restzeit und voraussichtliches Ende; ein pausierter Druck ist als "Pausiert" gekennzeichnet (ohne Ende). Unbekannte Angaben entfallen; getrennt oder ohne Druck erscheint nichts.
  Test: `packages/frontend/tests/unit/printerPrintJobs.test.tsx`.
- **R22**: Jede Drucker-Karte zeigt die letzten 5 erfassten Drucke dieses Druckers (Name, Beginn, Spulen, Gramm, Kosten, Fehlschlag). Eintraege eines mehrfarbigen Drucks erscheinen als ein Druck; fehlt bei einer Spule der Preis, werden keine Kosten genannt. Erfasst wird nach R7 bzw. R19 - was dort nicht gebucht wird, fehlt auch hier.
  Test: `packages/frontend/tests/unit/printerPrintJobs.test.tsx`, `tests/security/printJobs.test.ts`.
- **R23**: Neu erfasste Druckauftraege melden sich per "printjobs:changed"; offene Drucker-Seiten laden die Liste ohne Neuladen (auch nach einer Wiederverbindung).
  Test: `tests/security/printJobsChangedEvent.test.ts`.
- **R24**: Ab 0.47.1: Die Anleitung zum Verbinden erscheint auf der Drucker-Seite nur, solange keiner der angezeigten Drucker verbunden ist (auch ohne Drucker).
  Test: `packages/frontend/tests/unit/showSetupGuide.test.ts`.
- Am echten P1S bestaetigt (2026-11-29): Prozent des laufenden Drucks aktualisieren sich ohne Neuladen (R21).

## 1.6 AMS als Grafik (ab 0.48.0)

Reine Anzeige; Lesen und Zuordnen bleiben bei den geprueften Routen `/api/printers/:id/ams-slots` (VIEWER bzw. EDITOR).

- **R25**: Die Drucker-Karte zeigt die AMS angelehnt an die Bambu-App: je Fach Kuerzel (A1-D4, Ext), zugeordnete Spule, Fuellstand, Rolle mit gemeldetem Material und Farbe; bei einer AMS-Einheit auch die Filamentwege zur Duese. Mit Schreibrecht oeffnet ein Fach einen Dialog zum Zuordnen (ESC schliesst), ohne Schreibrecht sind die Faecher nicht anklickbar.
  Test: `packages/frontend/tests/unit/amsGraphic.test.tsx`.
- **R26**: Meldet der Drucker das geladene Fach (`tray_now`), ist es samt Weg hervorgehoben; meldet er die Luftfeuchte in Prozent (`humidity_raw`), steht sie ueber der AMS. Ohne Meldung entfaellt die Anzeige; die Stufe 1-5 (`humidity`) wird nicht gedeutet.
  Test: `packages/backend/tests/unit/bambuConnector.test.ts`, `packages/frontend/tests/unit/amsGraphic.test.tsx`.
- OP-P13 ✅ (2026-11-30): Am echten P1S ueber die Cloud kommen Luftfeuchte (`humidity_raw`) und geladenes Fach (`tray_now`) an; nach dem Laden war Fach 2 hervorgehoben, nach dem Entladen keines.
- OP-P14 ✅ (2026-11-30): Ein echter P1S, ueber die Bambu Cloud verbunden, liefert im Heimnetz ueber Port 6000 ein Kamerabild; der LAN-Only-Modus ist dafuer nicht noetig (der Drucker bleibt dabei in der Cloud). Bestaetigt nur fuer dieses Geraet und seine Firmware.

## 1.7 Kamerabild (ab 0.48.0)

Threat-Model: (1) Fremde oder Benutzer ohne Recht koennten das Bild (zeigt das Zuhause) sehen, den Access Code auslesen oder den Server zu beliebigen Adressen verbinden lassen. (2) Serverseitig erzwungen: Bild ab VIEWER im Lager des Druckers, Einrichten/Entfernen nur OWNER (ohne Zugriff 404), als Adresse nur IPv4 aus dem Heimnetz (10/8, 172.16/12, 192.168/16), Port fest 6000, Access Code nie in Antwort, Protokoll oder Log. (3) Negativ-Tests: `tests/security/printerCamera.test.ts`.

- **R27**: `PUT/DELETE /api/printers/:id/camera` richtet bei Cloud-Druckern IP-Adresse und Access Code ein bzw. entfernt sie (`Printer.cameraIpAddress`, `Printer.cameraAccessCode`); ohne neuen Code bleibt der gespeicherte. Lokale Drucker nutzen `ipAddress`/`accessCode` der Verbindung. Aenderungen stehen im Aenderungsprotokoll, der Code nur als "geaendert".
  Test: `tests/security/printerCamera.test.ts`.
- **R28**: `GET /api/printers/:id/camera/frame` liefert das juengste Bild als JPEG (`no-store`); je Drucker eine geteilte Verbindung, die nach 20 s ohne Abruf, nach 15 s ohne Bild oder bei Aenderung/Loeschen des Druckers endet. Fehlschlag: 409 mit dem Grund (nicht erreichbar, abgewiesen, kein Bild, unbekanntes Format), ohne Adresse oder Code; nicht eingerichtet: 404.
  Test: `tests/unit/bambuCamera.test.ts`, `tests/security/printerCamera.test.ts`.
- **R29**: Die Drucker-Karte zeigt das Bild (etwa alle 2 s neu, nach Fehler nach 10 s, nicht bei verdeckter Seite), laesst es ausblenden (je Browser gemerkt) und bietet dem Besitzer eines Cloud-Druckers die Einrichtung an: ab 0.48.1 als gestricheltes Feld mit Kamerasymbol und Button an der Stelle des Bildes; Ausblenden und Einstellungen sind Buttons mit Rahmen.
  Test: `packages/frontend/tests/unit/printerCamera.test.tsx`, `packages/frontend/tests/unit/cameraPolling.test.ts`.

- **R55**: ✅ Ab 0.76.0: Die Groesse des Kamerabilds ist waehlbar: "Klein" (halbe Breite), "Normal" (Vorgabe) und "Groß" (die Drucker-Karte nimmt die ganze
  Zeile ein, auf breiten Bildschirmen steht das Bild links neben den uebrigen Angaben; Knopf erst ab 640 px Breite). Je Drucker im Browser gemerkt; ein
  unbekannter gespeicherter Wert gilt als "Normal", bei ausgeblendetem Bild bleibt die Karte normal breit. Beim Umschalten wird das Bild nicht neu aufgebaut.
  Test: `packages/frontend/tests/unit/printerCamera.test.tsx`; Anordnung im Browser mit Testbild geprueft.

## 1.8 Filamentwechsel anzeigen (ab 0.49.0)

- **R30**: Meldet der Drucker einen Filamentwechsel, steht unter der AMS "Filament wird geladen / entladen / gewechselt …" mit dem Fach, soweit bekannt; dessen Weg ist bis zum Verteiler gezeichnet. Erkannt aus `stg_cur` (24 laden, 22 entladen, 4 wechseln), sonst aus dem oberen Byte von `ams_status` (1) mit dem Ziel `tray_tar` (255 = entladen). Nur mit bestehender Verbindung.
  Test: `packages/backend/tests/unit/bambuConnector.test.ts`, `packages/frontend/tests/unit/amsGraphic.test.tsx`.
- **R31**: Das geladene Fach zeigt der Weg bis zur Duese (Filamentfarbe mit gruenem Rand), dazu ab 0.50.0 das gruen ausgefuellte Kuerzel und die Zeile "Geladen: <Fach> · <Spule>"; der gruene Rahmen (`--color-ams-active`) heisst "ausgewaehlt" und erscheint, solange der Dialog zum Fach offen ist. Die Auswahl in Bambu Studio selbst meldet der Drucker nicht. Laden/Entladen aus FilaPilot heraus gibt es nicht (Bambu sperrt Steuerbefehle fuer Programme Dritter im Cloud-Betrieb).
  Test: `packages/frontend/tests/unit/amsGraphic.test.tsx`.
- OP-P15 ✅ (2026-11-30): Am echten P1S ueber die Cloud erschien beim Laden "Filament wird geladen … (A3)" mit dem Weg bis zum Verteiler.

## 1.9 Messwerte und Kammerlicht (ab 0.50.0)

Threat-Model: (1) Fremde oder Betrachter koennten am Geraet schalten oder eigene Befehle einschleusen. (2) Serverseitig erzwungen: EDITOR im Lager des Druckers (ohne Zugriff 404), der Client schickt nur `{ on }` ohne weitere Felder, der Befehl entsteht allein im Server und kann nur das Kammerlicht schalten, jedes Schalten steht im Aenderungsprotokoll. (3) Negativ-Tests: `tests/security/printerLight.test.ts`.

- **R32**: Die Drucker-Karte zeigt bei bestehender Verbindung Duesen- und Betttemperatur (mit Ziel), Luefter (Bauteil, Aux, Gehaeuse; ab 0.52.1 aus `fan_gear` (je ein Byte 0-255, auf Zehnerschritte gerundet), sonst aus den Stufen 0-15 abgerundet, beides wie in Bambu Studio) und Geschwindigkeit; nicht Gemeldetes entfaellt. Keine Kammertemperatur (P1S ohne Fuehler).
  Test: `packages/backend/tests/unit/bambuTelemetry.test.ts`, `packages/frontend/tests/unit/printerTelemetry.test.tsx`.
- **R33**: `POST /api/printers/:id/light` schaltet das Kammerlicht ueber die bestehende Verbindung (409, wenn getrennt). Der Schalter zeigt den vom Drucker gemeldeten Zustand (ab 0.50.1 als Schiebeschalter "Kammerlicht An/Aus", ohne Schreibrecht nur in Worten); bleibt die Rueckmeldung 8 s aus, erscheint ein Hinweis. Weitere Steuerbefehle gibt es nicht (Bambu sperrt sie im Cloud-Betrieb).
  Test: `tests/security/printerLight.test.ts`, `packages/frontend/tests/unit/printerTelemetry.test.tsx`.
- OP-P16 (teilweise ✅, 2026-12-01): Am echten P1S ueber die Bambu Cloud laesst sich das Kammerlicht schalten. Waehrend eines Drucks passten Duese, Druckbett, Geschwindigkeit, Fortschritt, Restzeit, Ende (1 min Abweichung), Luftfeuchte und geladenes Fach zu Bambu Studio. Lueftervergleich (2026-12-01): Bauteil und Gehaeuse passten, Aux stand in der App auf 80 % und in Bambu Studio auf 70 % (Bildschirmfotos zu verschiedenen Zeitpunkten).
- **Befund OP-P17 (2026-12-01, behoben in 0.51.0)**: Die Luefterstufen wurden aufgerundet, Bambu Studio rundet ab (`DevFan.cpp`: `floor(Stufe / 1.5) * 10` %). Am echten P1S bestaetigt am 2026-12-18 (Bauteil 100, Aux 70, Gehaeuse 60 wie in Bambu Studio).
- **R34**: Ab 0.51.0 steht beim laufenden oder pausierten Druck die Schicht ("Schicht 8 von 35") aus `layer_num`/`total_layer_num`; fehlt eines oder ist es unplausibel, entfaellt die Angabe.
  Test: `packages/backend/tests/unit/bambuTelemetry.test.ts`, `packages/frontend/tests/unit/printerPrintJobs.test.tsx`.
- OP-P18 ✅ (2026-12-03): Der echte P1S meldet die Schicht ueber die Cloud, sie passte zu Bambu Studio (Bildschirmfotos waehrend eines Drucks).
- **Befund OP-P19 (2026-12-03, behoben in 0.52.1)**: Bauteil (100 %) und Aux (70 %) passten zu Bambu Studio, das Gehaeuse stand zur selben Schicht auf 50 % statt 60 %. FilaPilot wertete nur die groben Stufen aus, Bambu Studio nimmt `fan_gear`, wenn vorhanden (`DevFan.cpp`, `FanControl.cpp`). Die Rohmeldung des Geraets liegt nicht vor; am echten P1S bestaetigt am 2026-12-18 (alle drei Werte wie in Bambu Studio). Test: `tests/unit/bambuTelemetry.test.ts`.
- **R35**: Ab 0.75.0: Access-Codes werden verschluesselt gespeichert (Schluessel aus `SESSION_SECRET`), vorhandene Klartext-Werte beim Start und nach einer Wiederherstellung umgestellt; ein nicht lesbarer Code gilt als fehlend. Test: `packages/backend/tests/security/printerSecretAtRest.test.ts`, `packages/backend/tests/unit/printerSecret.test.ts`

## Drucker-Seite am Desktop (ab 0.79.0)

Reine Anzeige, keine neue Route; Zuordnen, Kamera, Verbindung und Verschieben laufen ueber die bestehenden, geprueften Routen.

- **R56**: Ein einzelner Drucker bekommt am Desktop die ganze Breite, ab zwei stehen die Karten nebeneinander. Ab rund 900 px Kartenbreite stehen Kamerabild und laufender Druck links (Prozentzahl gross), Messwerte, AMS und letzte Drucke rechts; die Bildgroesse (Klein/Normal/Groß, im Bild) bestimmt die Breite der Kameraspalte. Schmaler bleibt es eine Spalte. Verbindungsart und Sync-Modus stehen im Kopf der Karte; Kamera-Einstellungen, Kamera ausblenden, Verbindung aendern und Verschieben liegen in einem Menue (ESC und Klick daneben schliessen). Eine eigene Seitenueberschrift entfaellt, sie steht in der Kopfleiste.
  Test: `packages/frontend/tests/unit/printerLayout.test.tsx`, `packages/frontend/tests/unit/printerCamera.test.tsx`.
- **R57**: Meldet der Drucker in einem Fach eine andere Materialart als die der zugeordneten Spule, ist die Spule im Fach farbig markiert, und unter der AMS steht Fach, gemeldetes Material und zugeordnete Spule. Farbabweichungen werden nicht gemeldet.
  Test: `packages/frontend/tests/unit/printerLayout.test.tsx`.

## Drucker mit mehreren Lagern teilen (ab 0.81.0)

Threat-Model: (1) Wer nur auf eines der Lager Zugriff hat, koennte Spulen des anderen sehen oder veraendern, fremde AMS-Faecher leeren oder den Drucker verwalten; Fremde koennten sich einen Drucker ins eigene Lager holen. (2) Serverseitig erzwungen: Teilen nur als Besitzer beider Lager; Verbindung, Kamera-Einrichtung, Verschieben und Loeschen bleiben beim Lager des Druckers; Faecher belegen und leeren sowie Spulen anlegen nur mit Bearbeitungsrecht im betroffenen Lager; Live-Meldungen nur an die beteiligten Lager. (3) Negativ-Tests: `tests/security/printerShare.test.ts`, `tests/realtime/printerShareEvents.test.ts`.

Entscheidung (2026-12-27): Ein Drucker gehoert weiter zu genau einem Lager (Verbindung, Bambu-Konto) und kann mit weiteren geteilt werden (Tabelle `printer_shares`); siehe [lager.md im Entwurf](../design/lager.md). Kein zweites Anlegen derselben Seriennummer.

- **R59**: Der Besitzer teilt einen Drucker ueber "Mit Lager teilen" (`PUT /api/printers/:id/shares`) mit Lagern, in denen er ebenfalls Besitzer ist. Ohne Anmeldung 401, Bearbeiter 403, ohne Zugriff auf das Drucker- oder ein neues Ziel-Lager 404, das eigene Lager oder ungueltige Eingaben 400. Herausnehmen beendet den Zugriff und nimmt die Spulen dieses Lagers aus den Faechern; Verschieben des Druckers beendet jedes Teilen.
  Test: `packages/backend/tests/security/printerShare.test.ts`, `packages/frontend/tests/unit/printerShare.test.tsx`.
- **R60**: Mitnutzende Lager sehen den Drucker (Liste, Status, Kamerabild, AMS, letzte Drucke, Live-Meldungen) und schalten mit Bearbeitungsrecht das Licht. Verbindung aendern, Kamera einrichten, Verschieben und Loeschen bleiben beim Lager des Druckers. Antworten enthalten keine Zugangscodes. Beim Versuch, denselben Drucker nochmal anzulegen, nennt die Meldung das Lager nur, wenn man Zugriff darauf hat.
  Test: `packages/backend/tests/security/printerShare.test.ts`, `packages/backend/tests/realtime/printerShareEvents.test.ts`.
- **R61**: In die Faecher kommen Spulen aus allen beteiligten Lagern, in denen man bearbeiten darf, mit Angabe des Lagers. Ein Fach leeren darf nur, wer die Spule darin bearbeiten darf; eine eigene Spule darf die eines anderen Lagers ersetzen (im Fach steckt nur eine Rolle). Ansehen koennen alle beteiligten Lager bei jedem Fach Material, Farbe und Lagername.
  Test: `packages/backend/tests/security/printerShare.test.ts`, `packages/frontend/tests/unit/printerShare.test.tsx`.
- **R62**: Verbrauch und Druckauftraege zaehlen im Lager der Spule (`PrintJob.inventoryId`), lokal wie ueber die Cloud-Historie; Liste und Statistik eines Lagers zeigen die Drucke seiner Spulen.
  Test: `packages/backend/tests/integration/printerShare.test.ts`.
- **R63**: Eine in ein anderes Lager verschobene Cloud-Spule bekommt weiter das Restgewicht aus dem Bambu-Konto ihres bisherigen Lagers (auch ohne Teilen), wird bei Entfernen in der Cloud archiviert und nicht doppelt angelegt. Nutzt das neue Lager den Drucker mit, bleibt sie beim Verschieben im Fach und wird ueber den Chip automatisch zugeordnet.
  Test: `packages/backend/tests/integration/printerShare.test.ts`, `packages/backend/tests/integration/bambuSyncMovedSpool.test.ts`.
- **R64**: Teilt sich das Konto-Lager einen Drucker, wird jede neue Cloud-Spule nachgefragt statt angelegt: ungeoeffnete (z.B. aus der Wunschliste angelegte) und archivierte Spulen aller beteiligten Lager mit Lagername, sonst "neu anlegen im Lager X". Nur Lager, in denen der Benutzer bearbeiten darf; ein anderes Ziel ergibt 404. Eine so verknuepfte oder angelegte Spule wird vom selben Konto weiter abgeglichen. Automatische Laeufe legen dabei nichts an.
  Test: `packages/backend/tests/integration/printerShare.test.ts`, `packages/backend/tests/security/printerShare.test.ts`, `packages/frontend/tests/unit/printerShare.test.tsx`.
- **R65**: Ueber der Drucker-Karte nennt der Hinweis beim Besitzer und beim Mitnutzer das Wort "Lager" und jeden Lagernamen in Anfuehrungszeichen ("Geteilt mit Lager" bzw. "Lagern", "Geteilt aus Lager").
  Test: `packages/frontend/tests/unit/printerShare.test.tsx`.
