# Mehrere Lager

Design: `docs/design/lager.md` (abgestimmt 2026-09-26). Umgesetzt in Version 0.13.0.

## 1.0 Ist-Stand
- Ein **Lager** (`Inventory`) ist ein benannter Filament-Bestand mit eigenen Spulen, Druckern, Dashboard, Statistik und
  Mitgliedern (`InventoryMember` mit Rolle `OWNER`/`EDITOR`/`VIEWER`). Hersteller, Materialien, Benutzer, E-Mail und
  Sicherungen bleiben gemeinsam. Jeder angemeldete Benutzer darf ein Lager anlegen und wird dessen Besitzer; Admins sind in
  jedem Lager Besitzer, ohne Mitglied zu sein.
- Zugriff wird serverseitig bei jeder Route aus der Datenbank berechnet (`services/inventoryAccess.ts`): ohne Zugriff 404
  (das Lager bleibt unsichtbar), zu wenig Rechte 403. Lesen `VIEWER`, Spulen schreiben `EDITOR`, Lager/Mitglieder/Drucker
  verwalten `OWNER`, Verschieben braucht `EDITOR` im Quell- und Ziel-Lager.
- Routen: `/api/inventories` (+ Mitglieder, Kandidaten), Spulen/Fotos/Drucker/Protokoll mit `inventoryId`
  (`inventoryId=all` = alle eigenen Lager, nur lesen). Ein Lager loeschen raeumt Spulen, Fotos, Drucker, Druckauftraege und
  Mitgliedschaften in einer Transaktion auf und verlangt den exakten Namen.
- Live-Status der Drucker (Socket.IO) geht nur an den Raum des Lagers `inventory:<id>`; Raeume folgen den Mitgliedschaften
  (Abgleich nach jeder Aenderung und jede Minute).
- Datenuebernahme: `ensureDefaultInventory()` legt beim Start (und nach dem Einspielen einer alten Sicherung) das
  "Hauptlager" an, macht bestehende Benutzer zu Mitgliedern (Admins Besitzer, andere Bearbeiter) und ordnet Spulen und Drucker
  ohne Lager zu. `inventoryId` war in der Datenbank zunaechst optional (`db push` kann keine Daten umschreiben) und ist seit 0.42.0 Pflicht (R14).
- Oberflaeche: Umschalter (Seitenleiste, am Handy Kopfzeile; bei nur einem Lager ohne Auswahlliste), "Alle Lager"-Dashboard,
  Einstellungen -> Lager (anlegen, umbenennen, Farbe, Mitglieder, Loeschen mit Namen), Spule in anderes Lager verschieben,
  Lager-Filter im Protokoll. Ohne Lager zeigt die App eine Einladung zum Anlegen.

## 1.1 Offene Punkte
- OP-L1 ✅ (0.14.0): Import aus der Bambu-Cloud pro Lager, siehe `bambu-import.md`.
- OP-L2 ✅ (0.42.0): `Spool.inventoryId` und `Printer.inventoryId` sind jetzt Pflicht (`String`, NOT NULL), siehe R14. Folge: Sicherungen vor 0.13.0 lassen sich nicht mehr einspielen (R14).
- OP-L3 ✅ (0.43.0): Ein Drucker laesst sich in ein anderes Lager verschieben, siehe R16 (vorher: loeschen und neu anlegen).
- OP-L4 ✅ (0.43.0): Ein Benutzer, der in einem Lager der einzige Besitzer ist, kann nicht geloescht werden, siehe R15 - es entsteht kein Lager ohne Besitzer mehr.
- OP-L5 ✅ (0.21.3): `GET /api/inventories/:id/audit-log` (Rolle `OWNER`) zeigt das Protokoll dieses einen Lagers -
  serverseitig fest auf dessen `inventoryId` begrenzt (kein Filter kann das umgehen), ohne die admin-weiten
  Auswahllisten (welche Nutzer/Lager es sonst noch gibt). Siehe R13.

## 1.2 Anforderungen
- **R1** ✅ Zugriff auf ein Lager nur fuer Mitglieder und Admins; ohne Zugriff 404 (Lager, Mitglieder, Spulen, Fotos, Drucker, Status).
  Tests: `tests/security/inventories.test.ts`, `spoolsInventories.test.ts`, `printers.test.ts`
- **R2** ✅ Rollen: `VIEWER` nur lesen (Schreiben 403), `EDITOR` Spulen aendern, `OWNER` Lager, Mitglieder und Drucker verwalten.
  Tests: `tests/security/inventories.test.ts`, `spoolsInventories.test.ts`, `printers.test.ts`
- **R3** ✅ Lager anlegen (jeder Angemeldete wird Besitzer), Name eindeutig ohne Gross-/Kleinschreibung (409), Eingaben validiert (400).
  Test: `tests/security/inventories.test.ts`
- **R4** ✅ Der letzte Besitzer kann nicht entfernt oder herabgestuft werden (409); Mitglieder verlassen ein Lager selbst, fremde entfernt nur ein Besitzer.
  Test: `tests/security/inventories.test.ts`
- **R5** ✅ Spulenliste und Statistik je Lager; `inventoryId=all` nur ueber eigene Lager (Admins alle); ohne Angabe 400.
  Test: `tests/security/spoolsInventories.test.ts`
- **R6** ✅ Spule verschieben braucht `EDITOR` im Quell- und Ziel-Lager; das Protokoll haelt Vorher/Nachher-Lager fest.
  Test: `tests/security/spoolsInventories.test.ts`
- **R7** ✅ Drucker gehoeren zu einem Lager (Anlegen/Aendern/Loeschen: Besitzer und Admin), das Lager laesst sich nicht wechseln; der Live-Status
  geht nur an Mitglieder des Lagers. Tests: `tests/security/printers.test.ts`, `tests/realtime/inventoryRooms.test.ts`
- **R8** ✅ Migration: Bestehende Spulen/Drucker landen im "Hauptlager", bestehende Benutzer werden Mitglieder; wiederholbar ohne Aenderung; Waisen kommen ins aelteste Lager.
  Test: `tests/integration/inventoryMigration.test.ts`
- **R9** ✅ Das Protokoll speichert das Lager (Name als Momentaufnahme) und laesst sich danach filtern; Lager-Vorgaenge werden protokolliert.
  Tests: `tests/security/audit.test.ts`, `tests/security/inventories.test.ts`
- **R10** ✅ Lager loeschen: nur `OWNER`, nur mit exaktem Namen (sonst 400), raeumt Spulen, Fotos, Drucker und Mitgliedschaften auf, andere Lager bleiben unberuehrt.
  Test: `tests/security/inventories.test.ts`
- **R11** ✅ Oberflaeche (Umschalter, "Alle Lager", Einstellungen -> Lager, Mitglieder-Dialog, Loeschen mit Namen, Betrachter ohne Bearbeiten-Knoepfe):
  manuell per Browser mit zwei Benutzern geprueft (2026-09-26).
- **R12** ✅ Ab 0.15.0: `POST /api/inventories/:id/move-spools` verschiebt alle Spulen (auch archivierte) samt Gewichtsverlauf: `OWNER` in der Quelle, `EDITOR` im Ziel,
  Quelle = Ziel 400, Fremde 404, anonym 401; wird protokolliert. Beim Verschieben einer einzelnen Spule zieht deren Verlauf mit. Test: `tests/security/moveSpools.test.ts`
  OP-L3 ✅ (ab 0.77.0 behoben, siehe R56): Cloud-verknuepfte Spulen wurden nach dem Verschieben neu angelegt bzw. im Ziel als "in der Cloud entfernt" archiviert.
- **R56** ✅ Ab 0.77.0: Ausgewaehlte Spulen (ungeoeffnet oder benutzt) lassen sich verschieben: im Menue einer Spule ("In anderes Lager …") oder mehrere unter "Mehrere ändern".
  `POST /api/spools/move` (SCOPE user): `EDITOR` in Quelle UND Ziel, ohne Zugriff 404, anonym 401, jede Spule muss zur Quelle gehoeren (sonst 404, nichts verschoben),
  Quelle = Ziel, leere oder doppelte Auswahl 400; wird je Spule protokolliert. Fuer jedes Verschieben (auch "Bearbeiten" und R12): Gewichtsverlauf zieht mit,
  die AMS-Zuordnung zu Druckern anderer Lager wird geloescht. `Spool.bambuAccountInventoryId` merkt sich das Lager, dessen Bambu-Konto die Spule kennt:
  dort legen Abgleich und Import sie nicht neu an; ein anderes Konto im Ziel archiviert sie nicht (kennt es die Spule selbst, aktualisiert es sie).
  Test: `tests/security/spoolMoveSelected.test.ts`, `tests/integration/bambuSyncMovedSpool.test.ts`, `packages/frontend/tests/unit/spoolMove.test.tsx`
- **R13** ✅ Ab 0.21.3: Protokoll eines einzelnen Lagers fuer dessen Besitzer (nicht nur Admins): `GET /api/inventories/:id/audit-log`,
  Rolle `OWNER` (Fremde 404, Bearbeiter/Betrachter 403); Filter (Bereich/Aktion/Zeitraum/Suche) wie beim admin-weiten
  Protokoll, aber `inventoryId` ist serverseitig fest gesetzt. Oberflaeche: "Verlauf"-Knopf bei Einstellungen -> Lager
  (`components/InventoryAuditModal.tsx`). Test: `tests/security/inventoryAudit.test.ts`
- **R14** ✅ Ab 0.42.0: `Spool.inventoryId` und `Printer.inventoryId` sind in der Datenbank Pflicht (NOT NULL, Fremdschluessel mit `onDelete: Restrict`). Die Datenbank
  verweigert Zeilen ohne oder mit unbekanntem Lager; `ensureDefaultInventory()` legt nur noch das Hauptlager samt Mitgliedschaften an (keine Zuordnung
  lagerloser Zeilen mehr); `requireAccessToObjectInventory` kennt keinen Sonderweg fuer Objekte ohne Lager mehr (vorher: nur fuer Admins erreichbar).
  Das Update gleicht das Schema ohne `--accept-data-loss` ab (Release-Gate `scripts/check-schema-upgrade.sh` bestanden, siehe `install.md` R3).
  Befund/Grenze: Eine Sicherung aus der Zeit vor den Lagern (vor 0.13.0, kein `CREATE TABLE public.inventories` im Dump) laesst sich nicht mehr in das
  Schema ueberfuehren; `startRestore` weist sie VOR jedem Eingriff ab (400, es wird nichts gesichert, geloescht oder eingespielt, `services/backupCompatibility.ts`).
  Das ersetzt die Zusage aus dem Design (`docs/design/lager.md`, "aeltere Sicherung bleibt wiederherstellbar").
  Test: `tests/integration/inventoryMigration.test.ts` (Datenbank verweigert Spule/Drucker ohne Lager, Hauptlager-Anlage),
  `tests/integration/backupCompatibility.test.ts` und `tests/integration/restoreService.test.ts` (alte Sicherung wird vor dem Eingriff abgewiesen).
- **R15**: Ab 0.43.0: `DELETE /api/users/:id` (Admin) wird mit 409 abgewiesen, solange der Benutzer in mindestens einem Lager der EINZIGE Besitzer ist; die Meldung nennt
  die Lager (`inventoryService.inventoryNamesWithSoleOwner`, eine Abfrage). Erst einen anderen Besitzer festlegen oder das Lager loeschen. Bleibt ein anderer Besitzer, geht das Loeschen
  wie bisher (Mitgliedschaften entfallen). Test: `tests/security/userDeleteLastOwner.test.ts` (409 inkl. Lager-Name und Benutzer bleibt bestehen, USER 403, anderer Besitzer vorhanden -> 200).
- **R16**: Ab 0.43.0: `PATCH /api/printers/:id` nimmt zusaetzlich `inventoryId` an und verschiebt den Drucker. Serverseitig: OWNER im alten UND im neuen Lager (Admins gelten ueberall als OWNER),
  ein Ziel ohne Zugriff ist unsichtbar (404), ein nicht existierendes Ziel 404, eine ungueltige ID 400, Editor/Betrachter 403, ohne Anmeldung 401. In EINER Transaktion werden die
  AMS-Zuordnungen des Druckers geleert (sie meinen Spulen des alten Lagers); der Auftragsverlauf bleibt am Drucker und wechselt mit (Statistik beider Lager aendert sich entsprechend); die MQTT-Verbindung
  und die Live-Status-Raeume laufen sofort mit dem neuen Lager weiter (`refreshSocketAccess`). Der Lagername steht im Aenderungsprotokoll (`printerSnapshot.lager`). Gleiches Ziel wie bisher:
  nichts wird geleert. Oberflaeche: Knopf "In anderes Lager verschieben" an der Drucker-Karte (nur Besitzer, `components/PrinterMoveModal.tsx`), nur Lager mit Besitzer-Rolle zur Auswahl.
  Test: `tests/security/printerMove.test.ts`, `tests/security/printers.test.ts`; Oberflaeche manuell im Browser.
- **R17**: Ab 0.54.0: Ein Lager hat einen optionalen Standard-Lagerort fuer neue Spulen (hoechstens 60 Zeichen, leer = keiner). Setzen nur
  durch Besitzer ueber `PATCH /api/inventories/:id`; eine Aenderung ohne dieses Feld laesst ihn stehen; Protokoll-Eintrag. Oberflaeche:
  Einstellungen -> Lager -> "Bearbeiten" (vorher "Umbenennen"), mit den schon benutzten Orten zur Auswahl.
  Test: `tests/security/spoolDefaults.test.ts`
- **R18**: Ab 0.55.0: Je Lager gibt es den Schalter "Leergewicht und Wiegen verwenden" (`Inventory.tareWeightEnabled`, Standard ein). Nur Besitzer
  (Admins gelten als Besitzer) aendern ihn ueber `PATCH /api/inventories/:id` (Zod: boolescher Wert; ohne das Feld bleibt er stehen;
  Protokoll-Eintrag). Ausgeschaltet erzwingt der Server: `POST /api/spools/:id/weigh` -> 409, `PATCH /api/spools/bulk` mit Leergewicht -> 400
  ohne jede Aenderung, neue Spulen aus Mehrfach-Anlage und Bambu-Cloud bekommen kein Standard-Leergewicht. Die Oberflaeche blendet aus: Aktion
  "Wiegen", Feld "Leergewicht" im Spulen-Dialog, Leergewicht in "Mehrere aendern" (Feld, Zeile je Spule, Filter "fehlende Angaben"); das
  Standard-Leergewicht in den Stammdaten erscheint nur, solange mindestens ein Lager den Schalter eingeschaltet hat. Gespeicherte Werte werden
  nicht geloescht (auch beim Bearbeiten einer Spule nicht); Spoolman-Import und Zusammenfuehren behalten sie. Einzelnes Anlegen/Aendern einer
  Spule ueber die Schnittstelle wird nicht eingeschraenkt (keine Rechte-Frage, nur Anzeige).
  Test: `packages/backend/tests/security/tareWeightToggle.test.ts`, `packages/backend/tests/integration/spoolDefaults.test.ts`,
  `packages/frontend/tests/unit/tareWeightToggle.test.tsx`
