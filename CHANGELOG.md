# Changelog

Alle nennenswerten Aenderungen an FilaPilot werden hier festgehalten.
Format angelehnt an [Keep a Changelog](https://keepachangelog.com/), Versionierung nach SemVer.

Schreibregel: Die Punkte unter "Hinzugefuegt", "Geändert", "Behoben" und "Sicherheit" erscheinen in der App
(Änderungsverlauf) und sind in einfacher Sprache aus Sicht der Benutzer geschrieben - ohne Fachbegriffe.
Technisches für Admins (Datenbank, Skripte, Einstellungen des Servers) steht unter "Hinweis zum Update" und
erscheint nicht in der App.

## [0.87.4] - 2027-01-01

### Geändert
- Wenn die Anmeldung bei der Bambu-Cloud abgelaufen ist, verschwindet die Verbindung nicht mehr still. Auf der Spulen-Seite und im Dashboard steht, dass du dich neu anmelden musst.

## [0.87.3] - 2027-01-01

### Sicherheit
- Ein Baustein für die Live-Verbindungen wurde aktualisiert. Über zwei darin bekannt gewordene Schwachstellen hätte jemand den Server lahmlegen können.

## [0.87.2] - 2027-01-01

### Geändert
- Ist die Bambu-Cloud verbunden, ist der Knopf „Aus Bambu-Cloud importieren“ weg. Neu anmelden, trennen und Spulen auswählen findest du unter „Verbindung verwalten“ in der Zeile mit der letzten Aktualisierung.
- „Aus Spoolman importieren“ ist jetzt ein kleiner Link neben „Exportieren“.

### Behoben
- Wenn Bambu die gemerkte Anmeldung nicht mehr annimmt, stand dort „Bambu hat unerwartet geantwortet“. FilaPilot sagt jetzt, dass du dich neu anmelden musst.

## [0.87.1] - 2026-12-30

### Geändert
- „Druckdatei prüfen“ und „Inventurliste drucken“ sind jetzt richtige Knöpfe oben auf der Spulen-Seite, direkt neben „Aus Cloud aktualisieren“.

## [0.87.0] - 2026-12-30

### Hinzugefuegt
- Druckdatei prüfen geht jetzt auch mit .stl und normaler .3mf: FilaPilot schätzt aus der Form grob den Verbrauch und sagt „reicht deutlich“, „knapp – bitte slicen“ oder „reicht nicht“. Genau wird es weiterhin nur mit der geslicten Datei.

### Hinweis zum Update
- Die Update-Aufgabe erledigt alles selbst, die Datenbank bleibt unverändert.

## [0.86.0] - 2026-12-30

### Hinzugefuegt
- Druckdatei prüfen (Seite „Spulen“): Du wählst eine geslicte Datei (.gcode.3mf oder G-Code) und siehst zu jedem Filament die passende Spule und ob der Rest reicht. Die Datei bleibt auf deinem Gerät, gebucht wird nichts.

### Geändert
- Die Seite „Passwort vergessen“ erklärt jetzt, was du tun kannst, wenn keine E-Mail ankommt.

### Sicherheit
- Die Programmteile auf dem Server können sich keine zusätzlichen Rechte mehr verschaffen.

### Hinweis zum Update
- Die Update-Aufgabe erledigt alles selbst, die Datenbank bleibt unverändert. Neu in docker-compose.yml: `no-new-privileges` für alle Dienste und eine Funktionsprüfung für das Backend (im Container Manager als „healthy“ sichtbar).

## [0.85.1] - 2026-12-29

### Behoben
- Durchsichtiges Filament aus der Bambu-Cloud wird als „Transparent“ angezeigt und nicht mehr als „Schwarz“. Schon falsch übernommene Spulen berichtigt der nächste Abgleich von selbst, sofern du Farbe und Name nicht geändert hast.

## [0.85.0] - 2026-12-29

### Hinzugefuegt
- Du kannst dein FilaPilot mit anderen FilaPilot-Installationen verbinden (Einstellungen → Verbindungen): Eine Seite erzeugt einen Einladungscode, die andere gibt ihn ein.
- Ein Lager lässt sich für eine Person in der anderen Installation freigeben, zum Ansehen oder Bearbeiten, auf Wunsch mit Drucker, AMS-Fächern, Kamerabild und Kammerlicht. Du legst jede Freigabe einzeln fest und kannst sie jederzeit beenden.
- Sammelbestellungen über mehrere Installationen: Auf der Wunschliste und bei SizzleBrothers wechselst du zwischen deiner Liste und der gemeinsamen, schickst eigene Wünsche dorthin und übernimmst die gelieferten Spulen in dein Lager.
- Spulen und ganze Lager kannst du in eine andere Installation verschieben, über die Verbindung oder per Datei, mit Fotos und auf Wunsch mit Verbrauchsverlauf und Drucker.

### Geändert
- Abgegebene Spulen und Drucker zählen nicht mehr zum Bestand eines Lagers. Im Archiv steht bei den Spulen „abgegeben“.

### Behoben
- Auf der Seite mit den Zusatzfeldern erscheint bei einem Ladefehler jetzt ein verständlicher Text.

### Hinweis zum Update
- Die Datenbank bekommt neue Tabellen und Spalten; die Update-Aufgabe erledigt das selbst, es geht nichts verloren.
- Wer Lager oder Drucker für andere freigeben will, braucht den Zugriff von außen über https (Installationsanleitung, Teil F).

## [0.84.1] - 2026-12-29

### Geändert
- Über einem geteilten Drucker steht jetzt „Geteilt mit Lager „Name““ statt „Geteilt mit: Name“, passend zu „Geteilt aus Lager“.

## [0.84.0] - 2026-12-27

### Geändert
- Solange im Lager eine unbenutzte Spule liegt, legt die App aus der Bambu-Cloud keine neue Spule mehr ohne deine Bestätigung an. Sie fragt „Welche Spule ist das?“, mit Vorschlägen und jeder weiteren unbenutzten Spule zur Auswahl.
- Auch beim Cloud-Import von Hand wählst du je Zeile die passende Spule im Bestand oder „neu anlegen“.

### Behoben
- Erkannt werden jetzt auch Spulen, die schon als geöffnet gelten (z. B. vorher ins AMS-Fach gelegt), unter einem allgemeinen Material stehen oder deren Cloud-Eintrag neu angelegt wurde. „Bestand aufräumen“ findet sie ebenfalls.
- Keine doppelten Spulen mehr bei mehreren gleichen Rollen, bei gleichzeitigen Abgleichen, bei geteilten Druckern oder wenn die gewählte Spule inzwischen vergeben ist.

## [0.83.1] - 2026-12-27

### Behoben
- Eine neue Spule aus der Bambu-Cloud wird wieder deiner ungeöffneten zugeordnet, auch wenn die Cloud das Material anders schreibt („ASA-Aero“ statt „ASA Aero“). Vorher entstanden ein zweites Material mit falschen Temperaturen und eine zweite Spule.
- Schon doppelt angelegte Materialien werden beim Start zusammengelegt. Die doppelte Spule erscheint danach unter „Bestand aufräumen“.
- Kennt die App ein Material aus der Cloud nicht, fragt sie nach ungeöffneten Spulen mit gleicher Farbe und Art, statt ohne Rückfrage neu anzulegen.

## [0.83.0] - 2026-12-27

### Hinzugefuegt
- Du kannst eine Inventurliste drucken (Seite „Spulen“, „Inventurliste drucken“): je Spule ein Kästchen zum Abhaken, nach Lagerort sortiert, mit Platz für Spulen, die in der App fehlen. Über den Druckdialog geht auch eine PDF-Datei.

## [0.82.0] - 2026-12-27

### Hinzugefuegt
- In der Listen-Ansicht der Spulen kannst du mehrere Spulen anhaken (oder alle angezeigten) und gemeinsam bearbeiten: in ein anderes Lager verschieben, auf die Wunschliste setzen, als geöffnet markieren, archivieren oder wiederherstellen.
- Für die angehakten Spulen kannst du auf einmal eine Notiz ergänzen, ersetzen oder entfernen und Lagerort, Kaufpreis, Kaufdatum und Leergewicht setzen.
- Auch unter „Mehrere ändern“ gibt es jetzt das Kaufdatum.

### Behoben
- Auf dem Handy ragt die Listen-Ansicht der Spulen nicht mehr über den rechten Bildschirmrand hinaus.

## [0.81.0] - 2026-12-27

### Hinzugefuegt
- Du kannst einen Drucker mit einem weiteren Lager teilen (Menü mit den drei Punkten an der Drucker-Karte, „Mit Lager teilen“). Beide Lager sehen Status, Kamera, AMS und ihre Drucke, und Verbrauch zählt im Lager der jeweiligen Spule.
- Teilst du einen Drucker, fragt FilaPilot bei jeder neuen Spule aus der Bambu-Cloud, ob sie eine vorhandene ist oder in welches Lager sie gehört – auch bei Spulen, die aus der Wunschliste angelegt wurden.

### Geändert
- Versuchst du, denselben Drucker ein zweites Mal anzulegen, sagt dir FilaPilot, in welchem Lager es ihn schon gibt.

### Behoben
- Verschiebst du eine Spule aus der Bambu-Cloud in ein anderes Lager, wird ihr Restgewicht weiter aktualisiert.

### Hinweis zum Update
- Die Datenbank bekommt eine neue Tabelle und eine neue Spalte; das Update-Skript legt beides an, vorhandene Daten bleiben unverändert.

## [0.80.0] - 2026-12-26

### Hinzugefuegt
- Bei der Hitzebeständigkeit steht jetzt neben den Balken eine Temperatur, bis zu der ein Teil ungefähr in Form bleibt – auf der Vergleichsseite und bei den Eigenschaften unter einer Spule. Admins können den Wert je Materialart ändern.

## [0.79.0] - 2026-12-26

### Geändert
- Die Drucker-Seite nutzt am Computer die ganze Breite: links Kamerabild und laufender Druck mit großer Prozentzahl, rechts Temperaturen, AMS und die letzten Drucke. Die Größenwahl liegt im Kamerabild und bestimmt, wie viel Platz die Kamera bekommt.
- Kamera-Einstellungen, Kamera ausblenden, Verbindung ändern und Verschieben findest du jetzt im Menü mit den drei Punkten oben rechts an der Drucker-Karte.

### Hinzugefuegt
- Passt die Spule in einem AMS-Fach nicht zu dem Material, das der Drucker dort meldet, wird das Fach markiert und der Widerspruch darunter erklärt.

### Behoben
- Legst du eine andere Spule ein und startest gleich einen Druck, wird das AMS-Fach beim nächsten Abgleich mit der Bambu-Cloud auch während des Drucks richtig zugeordnet. Bisher blieb bis zum Druckende die alte Spule stehen.

## [0.78.0] - 2026-12-24

### Geändert
- Die Frage „Ist das schon im Bestand?“ erscheint jetzt auch nach dem automatischen Abgleich mit der Bambu-Cloud: beim Öffnen der Spulen-Seite und auf einer schon geöffneten Seite spätestens nach etwa einer Minute. Nach „Später entscheiden“ bleibt sie zu, bis du die Seite neu lädst oder eine weitere Spule dazukommt.
- Eine geöffnete Spulen-Seite zeigt das Ergebnis eines automatischen Abgleichs von selbst an.

## [0.77.0] - 2026-12-19

### Hinzugefuegt
- Spulen lassen sich in ein anderes Lager verschieben, ob ungeöffnet oder benutzt: über das Menü mit den drei Punkten an der Spule, oder mehrere auf einmal unter „Mehrere ändern“.

### Behoben
- Beim Verschieben einer Spule wird ihr AMS-Fach im bisherigen Lager geleert.
- Eine verschobene Spule aus der Bambu-Cloud wird beim nächsten Abgleich nicht mehr im alten Lager neu angelegt und im neuen Lager nicht mehr fälschlich archiviert.

### Hinweis zum Update
- Die Datenbank bekommt eine zusätzliche Spalte; das erledigt das Update-Skript wie gewohnt.

## [0.76.0] - 2026-12-19

### Hinzugefuegt
- Drucker: Die Größe des Kamerabilds lässt sich wählen (Klein, Normal, Groß). Bei „Groß“ nimmt der Drucker die ganze Breite ein. Die Wahl merkt sich das Gerät je Drucker; „Groß“ gibt es erst ab Tablet-Breite.

## [0.75.1] - 2026-12-19

### Geändert
- Abrechnung der Sammelbestellung: Bei jedem Filament steht jetzt, ob es mit Spule oder als Nachfüllung bestellt ist, auch in der gespeicherten CSV-Datei und im kopierten Text.

## [0.75.0] - 2026-12-19

### Sicherheit
- Anmelden: Nach 15 falschen Passwörtern ist die Anmeldung für diesen Benutzernamen 15 Minuten gesperrt, egal von wo die Versuche kommen.
- Ein neues Passwort meldet alle anderen Geräte ab.
- Nur noch der Super-Admin darf Sicherungen herunterladen, hochladen und wiederherstellen sowie den Mailserver und den Sicherungsordner ändern.
- FilaPilot nimmt Änderungen nur noch von der eigenen Oberfläche an und ist besser gegen fremde Seiten und eingeschleuste Skripte geschützt.
- Die Zugangscodes der Drucker werden verschlüsselt gespeichert.
- Der Link zum Zurücksetzen des Passworts steht nicht mehr im Protokoll des Servers.
- Exportierte Excel- und CSV-Dateien können keine eingeschleusten Formeln mehr ausführen.
- Bausteine ersetzt und aktualisiert, für die Sicherheitslücken bekannt waren.

### Geändert
- Die App lädt beim ersten Öffnen nur noch etwa halb so viel und startet dadurch schneller.
- Vor jeder neuen Version wird die Datenbank automatisch gesichert, und installiert werden nur noch freigegebene Versionen.
- Der Unterbau der App ist auf den aktuellen Stand gebracht.

### Behoben
- Meldungen zeigen jetzt überall richtige Umlaute.
- Einstellungen: Neben den Reitern erscheint kein kleiner Rollbalken mehr.
- Protokolldateien wachsen nicht mehr unbegrenzt, und abgelaufene Anmeldungen werden aufgeräumt.

### Hinweis zum Update
- Das Update läuft wie gewohnt über die Aufgabe im Aufgabenplaner. Die neue Version sichert die Datenbank, bevor sie etwas ändert; klappt das nicht, läuft die bisherige Version weiter.
- Sicherungen liegen jetzt im Ordner `backups` des Projekts, die bisherigen werden übernommen. Mit einem Ordner `FilaPilot_Backup` im Benutzerordner eines Administrators wandern sie beim nächsten Lauf der Aufgabe dorthin (siehe Installationsanleitung).
- Nach einem Umzug auf eine andere NAS müssen die Zugangscodes der Drucker neu eingetragen werden.
- Meldet die Anmeldung nach dem Update „Diese Anfrage kommt nicht von der FilaPilot-Oberfläche“, trage die Adresse aus dem Browser als `FRONTEND_ORIGIN` ein.
- Vergessenes Administrator-Passwort ohne E-Mail-Versand: `docker compose exec -T backend node dist/scripts/resetPassword.js`.

## [0.74.0] - 2026-12-17

### Geändert
- Spulen: Am Computer ist das Suchfeld jetzt immer aufgeklappt. Am Handy bleibt es hinter dem Knopf „Suche“, damit mehr Platz bleibt.

## [0.73.0] - 2026-12-17

### Hinzugefuegt
- Spulen: Die Suche versteht jetzt Freitext. „PLA grau“ findet PLA und PLA Matte in allen Grautönen, auch wenn der Farbname kein „grau“ enthält. Die Reihenfolge der Wörter ist egal, englische Farbwörter („gray“) und Schreibweisen ohne Umlaut („gruen“) gehen auch, kleine Tippfehler werden verziehen.

### Behoben
- Ältere Spulen aus der Bambu-Cloud, die nur „Grau“ oder „Hellgrün“ hießen, bekommen jetzt den Namen aus dem Bambu-Shop (z. B. „Nardo-Grau“, „Grasgrün“), wenn ihr Farbwert genau passt. Selbst vergebene Namen bleiben unverändert.

## [0.72.0] - 2026-12-17

### Geändert
- „Welches Filament passt?“: Sobald du etwas auswählst oder ankreuzt, zeigt die Vergleichstabelle darunter sofort die Vorschläge (links der beste). Passt nichts, bleibt die Tabelle, wie sie ist.

## [0.71.0] - 2026-12-17

### Geändert
- „Welches Filament passt?“: Die Auswahl „Wofür ist das Teil?“ hat jetzt elf statt sechs Möglichkeiten, neu sind Gehäuse für Elektronik, Zahnräder und Scharniere, Stoßfestes (Clips, Schnappverbindungen), steife Halter und Vorrichtungen sowie Spielzeug.

## [0.70.0] - 2026-12-16

### Hinzugefuegt
- Abrechnung: „Als Spulen im Bestand anlegen“ gibt es jetzt auch hier.
- Abrechnung: Admins schließen eine Bestellung mit „Bestellung erledigt“ ab. Sind noch nicht alle Spulen angelegt, kommt zuerst dieser Dialog, mit „Nicht übernehmen“ geht es ohne weiter. Danach fragt FilaPilot, ob die bestellten Einträge gelöscht werden sollen. Noch offene Einträge bleiben stehen.

## [0.69.1] - 2026-12-16

### Behoben
- „Als Spulen im Bestand anlegen“: Vorausgewählt ist jetzt das Lager der Person, von der der Wunsch stammt. Zuerst zählt das Lager mit ihrem Namen, sonst das, das ihr am ehesten allein gehört. Bisher stand oft bei allen dasselbe Lager.

## [0.69.0] - 2026-12-16

### Hinzugefuegt
- Bestellbestätigung: Zubehör und Ersatzteile werden jetzt mit Preis übernommen. Zu jeder Position wählst du den passenden Wunsch, legst einen neuen an oder lässt sie weg. Passt der Name, ist der Wunsch schon ausgewählt.
- Bestellbestätigung: Hast du eine Bestellung schon übernommen, kannst du dieselbe Datei noch einmal hochladen und das Zubehör nachholen. Filament und Versand werden dabei nicht doppelt gebucht.

### Geaendert
- Kostenlose Zugaben werden als „Geschenk“ gekennzeichnet, im Import und in der Abrechnung (statt „0,00 €“).

### Behoben
- Wunschliste: Nach dem Hochladen der Bestellbestätigung fehlte bei Zubehör der Preis, obwohl er in der E-Mail stand.

## [0.68.0] - 2026-12-16

### Hinzugefuegt
- Wunschliste: „Hinzugefügt von“ lässt sich jetzt wählen, beim Anlegen und beim Bearbeiten. So kannst du etwas für jemand anderen eintragen. Diese Person darf den Wunsch dann ändern, bekommt die Nachricht bei Lieferbarkeit und zahlt ihn in der Abrechnung. Trägst du für jemand anderen ein und bist kein Admin, kannst du den Wunsch danach nicht mehr ändern.
- Wunschliste: Admins können mit „Wunschliste leeren“ alle Wünsche auf einmal löschen (nach einer Rückfrage), samt Bestellliste, Abrechnung und Versand-/Rabattbeträgen. Die gelöschten Wünsche stehen im Protokoll.

### Geaendert
- Smartphone: Der Vergleich mit dem Auswahlhelfer steht jetzt als „Helfer“ in der unteren Leiste.

## [0.67.0] - 2026-12-15

### Hinzugefuegt
- Vergleich: Der neue Auswahlhelfer „Welches Filament passt?“ fragt, wofür du drucken willst (zum Beispiel draußen, belastbar oder flexibel) und was dein Drucker kann (Gehäuse, gehärtete Düse, Trockner, Abzug). Er empfiehlt bis zu drei passende Materialarten mit Begründung und zeigt, wie viele Spulen du davon hast. Arten, die mit deiner Ausstattung nicht gehen, werden nicht empfohlen, sondern mit Grund aufgelistet. „Diese vergleichen“ übernimmt die Empfehlung in die Vergleichstabelle.

## [0.66.0] - 2026-12-15

### Hinzugefuegt
- Spulen (Listenansicht): Unter jeder Spule gibt es jetzt „Eigenschaften von PETG“ (oder der jeweiligen Materialart). Aufgeklappt siehst du die Bewertungen, Hinweise wie „Gehäuse nötig“ oder „Trocknen empfohlen“, die Temperaturen und wofür das Material taugt. „Mit anderen vergleichen“ öffnet den Vergleich mit dieser Art in der ersten Spalte.

## [0.65.0] - 2026-12-15

### Hinzugefuegt
- Neue Seite „Vergleich“: Wähle bis zu drei Materialarten (zum Beispiel PLA, PETG, ASA) in Auswahllisten und sieh auf einen Blick Druckbarkeit, Festigkeit, Zähigkeit, Hitzebeständigkeit, Flexibilität, Wetterfestigkeit, Temperaturen, ob ein Gehäuse oder Trocknen nötig ist und wofür das Material taugt. Der beste Wert jeder Zeile ist hervorgehoben, Nachteile sind gelb. Die Zeile „Spulen auf Lager“ zeigt, was du schon da hast.
- Auf dem Smartphone erreichst du den Vergleich über „Sorten vergleichen“ im Dashboard, am Computer auch über die Seitenleiste.
- Einstellungen → Filamente: Admins können die Eigenschaften der Materialarten anpassen, auf den Standard zurücksetzen und für weitere Materialarten anlegen. Die Startwerte sind Richtwerte, keine Datenblattwerte.

### Hinweis zum Update
- Eine neue Tabelle `material_profiles` kommt mit dem normalen Update-Skript dazu, ohne Datenverlust. Die Standardwerte stehen im Programm, in der Tabelle stehen nur geänderte Eigenschaften.

## [0.64.2] - 2026-12-15

### Geändert
- Wunschliste: In den ersten 6 Stunden nach dem Termin, den der Shop für einen ausverkauften Wunsch nennt, prüft FilaPilot jetzt alle 15 Minuten. Danach geht es bis zum dritten Tag stündlich weiter.
- Wunschliste: Klappt das Lesen einer Shop-Seite einmal nicht, versucht FilaPilot es nach etwa einer halben Stunde noch einmal.

## [0.64.1] - 2026-12-15

### Geändert
- Wunschliste: Nach dem Termin, den der Shop für einen ausverkauften Wunsch nennt, prüft FilaPilot jetzt jede Stunde statt alle 6 Stunden – in den ersten drei Tagen. Wird es dann nicht lieferbar, geht es seltener weiter. So kommt die Mail schneller, wenn Filament nach dem Nachschub rasch wieder weg wäre.
- Wunschliste: Klappt das Lesen einer Shop-Seite einmal nicht, versucht FilaPilot es nach etwa einer Stunde wieder statt erst nach 3 Stunden. Nur wenn der Shop ausdrücklich bremst, wird länger gewartet.

## [0.64.0] - 2026-12-15

### Hinzugefuegt
- Wunschliste: FilaPilot prüft ausverkaufte Wünsche jetzt von selbst im Bambu-Shop: mindestens einmal am Tag, und nach dem Termin, den der Shop nennt, alle paar Stunden.
- Wunschliste: Ist ein ausverkaufter Wunsch wieder lieferbar, bekommt derjenige, der ihn eingetragen hat, eine E-Mail mit Link und Preis – einmal je Wunsch. Das gilt für Filament und für Zubehör mit Shop-Link.
- Mein Konto: Mit „E-Mail, wenn ein Wunsch wieder lieferbar ist“ kannst du diese Mails abschalten.

### Hinweis zum Update
- Damit die Mails ankommen, muss unter Einstellungen ein E-Mail-Server (SMTP) hinterlegt sein. Neue Spalten kommen mit dem normalen Update-Skript dazu, ohne Datenverlust.

## [0.63.0] - 2026-12-15

### Hinzugefuegt
- Wunschliste: „Jetzt prüfen“ liest jetzt auch die Seiten von Zubehör aus dem Bambu-Shop. Zubehör mit Shop-Link zeigt dann, ob es im Shop lieferbar ist, den Preis laut Shop und bei Ausverkauf den Termin, den der Shop nennt.
- Wunschliste: Hat die Shop-Seite mehrere Ausführungen (zum Beispiel verschiedene Schlauchgrößen), nimmt FilaPilot die aus dem Link. Fehlt sie im Link, steht ein Hinweis da, statt zu raten. Füge dann den Link der gewünschten Ausführung ein.
- Wunschliste: In der Bestellliste wird der Shop-Preis bei Zubehör als Preis je Stück vorgeschlagen. „Alle lieferbaren in die Bestellliste“ nimmt lieferbares Zubehör ohne Rückfrage mit. Links auf andere Shops werden nur gespeichert und angezeigt, nicht geprüft.

## [0.62.0] - 2026-12-13

### Hinzugefuegt
- Wunschliste: Neben Filament kannst du jetzt „Zubehör & Ersatzteile“ wünschen, zum Beispiel einen Aktivkohlefilter oder eine Düse. Wähle die Art oben im Fenster „Wunsch hinzufügen“.
- Wunschliste: Bei Zubehör kannst du den Link zur Produktseite einfügen. Daraus entsteht ein Titelvorschlag, und die Listen zeigen „Im Shop öffnen“. Die Lieferbarkeit wird bei Zubehör nicht geprüft.
- Wunschliste: Zubehör kommt ohne die Frage „Spule oder Nachfüllung?“ in die Bestellliste, bekommt dort einen Preis je Stück und zählt in der Abrechnung mit. Beim Anlegen von Spulen wird es ausgelassen.

### Geändert
- Wunschliste: In der Bestellliste heißen die Mengen jetzt „Stück“ statt „Spulen“.

## [0.61.1] - 2026-12-12

### Behoben
- SizzleBrothers-Wunschliste: Statt „Fehler 429“ steht jetzt verständlich da, dass der Shop gerade automatische Abfragen bremst. Die bisherigen Preise bleiben nutzbar.
- SizzleBrothers-Wunschliste: Bremst der Shop, fragt FilaPilot nicht sofort wieder nach, um die Sperre nicht zu verlängern. Beim Öffnen der Seite werden die Preise außerdem nur noch höchstens einmal pro Stunde neu geholt statt alle 5 Minuten. Der Knopf „Preise aktualisieren“ bleibt.

## [0.61.0] - 2026-12-11

### Hinzugefuegt
- SizzleBrothers-Wunschliste: In der Bestellliste gibt es jetzt „Alle als bestellt“, das alle noch offenen Einträge der Bestellliste auf „Bestellt“ setzt.
- SizzleBrothers-Wunschliste: Nach einer Bestellung räumt „Bestellung abschließen und leeren“ in der Bestellliste alles auf. Nach einer Rückfrage werden die Einträge der Bestellliste als erledigt markiert und zusammen mit allen anderen erledigten Wünschen aus Wunsch- und Bestellliste entfernt. Versand und Rabatt werden zurückgesetzt, offene Wünsche außerhalb der Bestellliste bleiben stehen. Schau dir vorher die Abrechnung an oder lade sie als CSV herunter, denn danach ist sie leer.

## [0.60.2] - 2026-12-07

### Behoben
- Wunschliste: Seit Version 0.60.0 erkannte „Jetzt prüfen“ Materialien nicht mehr, die im Shop gerade reduziert sind (zum Beispiel TPU for AMS). Bei diesen Wünschen fehlte die Marke zur Lieferbarkeit ganz. Sie werden wieder gelesen und zeigen Lieferbarkeit, Link und Termin.

## [0.60.1] - 2026-12-07

### Behoben
- Wunschliste: Im Fenster zum Hinzufügen und Bearbeiten bot das Material bei Bambu Lab auch ein allgemeines „PLA“ an, das es dort nicht gibt. Die Auswahl zeigt jetzt dieselben Materialien wie beim Hinzufügen einer Spule, bei Bambu Lab also nur dessen eigene wie „PLA Basic“. Ein schon gespeichertes, nicht passendes Material bleibt sichtbar, ist mit „gibt es hier nicht“ gekennzeichnet und lässt sich nicht mehr neu wählen. Wechselst du den Hersteller, wird ein nicht passendes Material zurückgesetzt.

## [0.60.0] - 2026-12-07

### Hinzugefuegt
- Wunschliste: Die Marke „Im Shop lieferbar“ bzw. „Im Shop ausverkauft“ ist jetzt ein Link. Er öffnet die Farbe direkt im Bambu-Shop in einem neuen Tab. Gibt es die Farbe im Shop nicht einzeln, öffnet er die Seite des Materials.
- Wunschliste: Ist ein Wunsch im Shop ausverkauft und nennt der Shop einen Termin, steht neben der Marke „Laut Shop wieder lieferbar: ca. 10.12.2026“. Nennt der Shop keinen Termin, zeigt FilaPilot auch keinen an. Es ist die Angabe des Shops („Versand ca.“), keine Zusage.

## [0.59.0] - 2026-12-06

### Hinzugefuegt
- Bambu-Cloud: Löschst du eine Spule in der Bambu-Cloud und setzt sie später wieder ein, fragt FilaPilot jetzt, ob es dieselbe Spule ist. Mit „wiederherstellen“ kommt deine archivierte Spule samt Verlauf zurück, statt dass eine zweite angelegt wird. Gefragt wird nur bei angebrochenen Spulen, volle Spulen gelten weiter als neue, ungeöffnete.

## [0.58.5] - 2026-12-06

### Geändert
- Wunschliste: „Wunsch hinzufügen“ steht jetzt in derselben Zeile wie die Reiter (neben „Abrechnung“) und spart so Platz in der Höhe. Auf dem Handy zeigt der Knopf nur ein Plus-Symbol.

## [0.58.4] - 2026-12-06

### Behoben
- Wunschliste: Im Fenster zum Bearbeiten sah eine Farbe wie „Schwarz“ bei PLA Matte auswählbar aus, obwohl der Hersteller sie dort nicht anbietet. Eine solche gespeicherte Farbe bleibt jetzt sichtbar, ist mit „gibt es hier nicht“ gekennzeichnet und lässt sich nicht mehr neu auswählen.

## [0.58.3] - 2026-12-06

### Geändert
- Wunschliste: Einen Wunsch hinzufügen oder bearbeiten geht jetzt in einem eigenen Fenster. Es öffnet sich über „Wunsch hinzufügen“ oder „Bearbeiten“, auch aus der Bestellliste, und schließt mit „Abbrechen“ oder der Taste Esc.

## [0.58.2] - 2026-12-06

### Behoben
- Wunschliste: Bei „Zur Wunschliste“ an einer Spule bekam der Wunsch teils eine Farbe, die es beim Hersteller für dieses Material gar nicht gibt (zum Beispiel „Schwarz“ bei PLA Matte, dort heißt sie „Anthrazit“). FilaPilot nimmt jetzt den Namen aus der Farbliste des Herstellers, wenn der Farbwert genau passt. Wünsche mit einer Farbe, die der Hersteller nicht anbietet, zeigen einen Hinweis, damit du sie unter „Bearbeiten“ ändern kannst.
- Wunschliste: Ein Klick auf „Bearbeiten“ schien nichts zu tun, weil das Formular oben außerhalb des sichtbaren Bereichs stand. Jetzt springt die Seite zum Formular, und darüber steht „Wunsch bearbeiten“.

## [0.58.1] - 2026-12-06

### Geändert
- Bestellliste: Beim Hochladen der Bestellbestätigung gibt es jetzt ein deutliches Ablagefeld. Du ziehst die E-Mail-Datei dorthin oder klickst auf das Feld, danach steht der Dateiname darin.

## [0.58.0] - 2026-12-06

### Hinzugefuegt
- Wunschliste: FilaPilot zeigt jetzt an, ob ein Wunsch im deutschen Bambu-Shop lieferbar, ausverkauft oder dort nicht zu finden ist. „Jetzt prüfen“ liest dafür die öffentlichen Produktseiten des Shops (höchstens einmal pro Minute). „Alle lieferbaren in die Bestellliste“ übernimmt auf einen Klick alle lieferbaren Wünsche, bei denen Spule oder Nachfüllung feststeht.
- Bestellliste: Mit „Bestellbestätigung hochladen“ liest FilaPilot die E-Mail der Bambu-Lab-Bestellbestätigung (Datei .eml) und ordnet die bestellten Filamente deinen Wünschen zu: Status „bestellt“, Lieferform und Preis kommen aus der Bestätigung. Filamente ohne Wunsch werden als neuer Wunsch für eine Person deiner Wahl angelegt. Name und Adresse aus der Mail werden nicht gelesen, Versand wird zu den Nebenkosten addiert, und eine Bestellung lässt sich nur einmal übernehmen. Beim Anlegen der Spulen im Bestand wird das Bestelldatum als Kaufdatum vorgeschlagen.

### Hinweis zum Update
- Schema: `WishlistItem.orderRef` und `WishlistItem.orderedAt` kommen neu hinzu (bei allen bisherigen Wünschen leer); das Update-Skript legt sie ohne Datenverlust an.

## [0.57.1] - 2026-12-06

### Behoben
- Bambu-Cloud: Spulen, deren Farbe die Cloud ohne Raute meldet (zum Beispiel PLA Matte in Schwarz), bekamen den Farbnamen „Unbekannt“. FilaPilot liest solche Farben jetzt richtig und nennt sie, wie im Shop, zum Beispiel „Anthrazit“. Schon angelegte Spulen ändert das nicht; dort kannst du die Farbe unter „Bearbeiten“ wählen.

## [0.57.0] - 2026-12-06

### Hinzugefuegt
- Bestellliste: Mit „Spulen im Bestand anlegen“ legt FilaPilot aus den Wünschen der Bestellliste ungeöffnete Spulen an, mit Hersteller, Material, Farbe, Lieferform (Spule oder Nachfüllung), Kaufdatum und dem Einzelpreis aus der Bestellliste. Das Lager wird für jede Person vorgeschlagen und lässt sich ändern. Wünsche, bei denen etwas fehlt, werden mit dem Grund angezeigt. Aus einem Wunsch entstehen nie zweimal Spulen; angelegte Wünsche sind als „Im Bestand angelegt“ markiert und stehen danach auf erledigt.

### Hinweis zum Update
- Schema: `WishlistItem.stockedAt` kommt neu hinzu (bei allen bisherigen Wünschen leer); das Update-Skript legt es ohne Datenverlust an.

## [0.56.0] - 2026-12-06

### Hinzugefuegt
- Wunschliste: Jeder Wunsch hat jetzt eine Lieferform: Filament mit Spule, Nachfüllung oder egal. Bei „Zur Wunschliste“ an einer ungeöffneten Spule steht sie schon richtig. In die Bestellliste kommt ein Wunsch nur, wenn feststeht, ob es eine Spule oder eine Nachfüllung sein soll; sonst fragt FilaPilot beim Auswählen nach. In der Bestellliste lässt sich die Lieferform je Position ändern, und der Preisvorschlag richtet sich danach.

### Geändert
- Bestellliste: Gleiche Wünsche werden nur noch zusammengefasst, wenn auch die Lieferform gleich ist. Eine Nachfüllung und eine Spule derselben Farbe sind getrennte Positionen. Bisherige Wünsche stehen auf „egal“; in der Bestellliste siehst du bei ihnen den Hinweis „Spule oder Nachfüllung noch offen“.

### Hinweis zum Update
- Schema: `WishlistItem.delivery` kommt neu hinzu (bei allen bisherigen Wünschen „egal“); das Update-Skript legt es ohne Datenverlust an.

## [0.55.0] - 2026-12-03

### Hinzugefuegt
- Lager: Besitzer eines Lagers können „Leergewicht und Wiegen“ abschalten (Einstellungen, Lager, „Bearbeiten“). Dann verschwinden die Aktion „Wiegen“, das Feld „Leergewicht“ beim Anlegen und Bearbeiten und alles zum Leergewicht in „Mehrere ändern“, und neue Spulen bekommen kein Standard-Leergewicht. Schon eingetragene Werte bleiben gespeichert, falls du den Schalter wieder einschaltest.

### Hinweis zum Update
- Schema: `Inventory.tareWeightEnabled` kommt neu hinzu (bei allen Lagern eingeschaltet); das Update-Skript legt es ohne Datenverlust an.

## [0.54.1] - 2026-12-03

### Behoben
- Spulen: Bei „Bestand aufräumen“ hat „Gleiche Farbe vorauswählen“ auch alte, fast leere Spulen aus der Cloud deinen erst später angelegten ungeöffneten Spulen zugeordnet, und neue volle Spulen gingen leer aus. Vorausgewählt wird jetzt nur eine Spule, die schon vorher in deinem Bestand war, zuerst für die vollsten Cloud-Spulen. Wo es zeitlich nicht passt, steht ein Hinweis oder eine Warnung.

## [0.54.0] - 2026-12-03

### Hinzugefuegt
- Spulen: Mit „Mehrere ändern“ wählst du mehrere Spulen aus und trägst Kaufpreis, Lagerort und Leergewicht für alle auf einmal ein. Du kannst nur fehlende Angaben ergänzen oder vorhandene überschreiben, und die Auswahl nach Hersteller, Material oder fehlenden Angaben filtern.
- Standardwerte: Je Hersteller kannst du ein Leergewicht der Spule hinterlegen (Einstellungen, Stammdaten) und je Lager einen Standard-Lagerort (Einstellungen, Lager, „Bearbeiten“). Neue Spulen bekommen diese Werte, auch die aus der Bambu-Cloud. Cloud-Spulen bekommen außerdem den zuletzt bezahlten Preis des Materials oder den Richtpreis.
- Spulen: Bei „Mehrere Spulen“ gibt es ein Suchfeld. Tippe zum Beispiel „5 basic weiß“ und drücke Enter, dann liegen fünf Spulen in der Liste.
- Spulen: Das Kaufdatum lässt sich beim Anlegen und Bearbeiten eintragen, bei mehreren Spulen einmal für die ganze Bestellung. Dort wählst du die Lieferform jetzt auch je Zeile.

### Behoben
- Spulen: Beim Bearbeiten einer Spule ging ein vorhandenes Kaufdatum verloren. Jetzt bleibt es erhalten.

### Hinweis zum Update
- Schema: `Manufacturer.defaultTareWeightG` und `Inventory.defaultLocation` kommen als leere Felder neu hinzu; das Update-Skript legt sie ohne Datenverlust an. Bereits gelöschte Kaufdaten lassen sich nicht automatisch wiederherstellen.

## [0.53.0] - 2026-12-03

### Hinzugefuegt
- Spulen: Mit „Bestand aufräumen“ führst du Spulen aus der Bambu-Cloud mit deinen ungeöffneten Spulen zusammen, die in Wahrheit dieselbe Rolle sind. Übrig bleibt deine Spule mit Kaufpreis, Kaufdatum und Lagerort; Restgewicht, Verbindung zur Cloud und der Druckverlauf kommen dazu. Du bestimmst jede Zuordnung selbst und bestätigst vor dem Zusammenführen.

### Behoben
- Spulen: Liegen mehrere gleiche ungeöffnete Spulen im Bestand, ist in der Rückfrage zur Cloud jetzt eine davon vorgewählt statt „als neue Spule anlegen“. Kaufdatum, Preis und Lagerort stehen dabei, damit du sie unterscheiden kannst. Passen mehrere verschieden benannte Farben, musst du selbst wählen.

## [0.52.1] - 2026-12-03

### Behoben
- Drucker: Die Lüfterwerte (Bauteil, Aux, Gehäuse) werden aus der genaueren Meldung des Druckers berechnet, wie in Bambu Studio. Bisher konnte ein Wert um 10 Prozent abweichen, zum Beispiel beim Gehäuselüfter 50 statt 60 Prozent.

## [0.52.0] - 2026-12-02

### Geändert
- Spulen: Beim Aktualisieren aus der Bambu-Cloud wird jetzt nachgefragt, wenn eine neue Spule zu einer ungeöffneten Spule in deinem Bestand passen könnte. Du wählst, ob sie mit dieser Spule verknüpft oder als neue Spule angelegt wird, damit nichts doppelt gezählt wird. Bisher wurde ohne Rückfrage eine neue Spule angelegt oder still verknüpft.
- Dashboard: Neue Spulen aus der Cloud, die noch auf deine Entscheidung warten, stehen unter „Braucht Aufmerksamkeit“. Auf der Spulen-Seite beantwortest du die Frage mit „Jetzt zuordnen“. Bis dahin wird nichts angelegt, auch nicht beim automatischen Abgleich.

## [0.51.1] - 2026-12-02

### Behoben
- Drucker: Drucke, bei denen die Spule im AMS noch nicht erfasst war oder inzwischen in einem anderen Fach steckt, werden beim nächsten Abgleich aus der Bambu-Cloud nachgetragen, wenn genau eine Spule dazu passt. Bisher fehlten sie dauerhaft in „Letzte Drucke“ und in der Statistik.

## [0.51.0] - 2026-12-01

### Hinzugefuegt
- Drucker: Beim laufenden Druck steht jetzt die Schicht, zum Beispiel „Schicht 8 von 35“.

### Behoben
- Drucker: Die Lüfter zeigen jetzt dieselben Prozentwerte wie Bambu Studio. Bisher stand manchmal 10 % zu viel da.

## [0.50.1] - 2026-11-30

### Geändert
- Drucker: Das Kammerlicht ist jetzt ein Schiebeschalter. Stellung, Farbe und das Wort „An“ oder „Aus“ zeigen, ob das Licht gerade brennt.

## [0.50.0] - 2026-11-30

### Hinzugefuegt
- Drucker: Die Karte zeigt jetzt Düsen- und Betttemperatur, die Lüfter und die Geschwindigkeit.
- Drucker: Das geladene Filament ist deutlicher zu erkennen: Kürzel des Fachs in Grün, Weg zur Düse mit grünem Rand und eine Zeile „Geladen: …“.
- Drucker: Das Licht in der Druckkammer lässt sich ein- und ausschalten (ab Bearbeiter). Ob dein Drucker den Befehl über die Bambu Cloud annimmt, zeigt sich beim ersten Versuch. Weitere Steuerungen sperrt Bambu für andere Programme.

## [0.49.0] - 2026-11-30

### Hinzugefuegt
- Drucker: Während Filament geladen, entladen oder gewechselt wird, steht das unter der AMS, und der Weg des betroffenen Fachs ist bis zum Verteiler gezeichnet, sofern der Drucker den Vorgang meldet.

### Geändert
- Drucker: Die AMS sieht nun wie in Bambu Studio aus: Das geladene Fach erkennt man am farbigen Weg bis zur Düse, der grüne Rahmen zeigt nur noch das Fach, das du gerade angetippt hast.

## [0.48.1] - 2026-11-29

### Geändert
- Drucker: „Kamera einrichten“ ist jetzt gut zu erkennen: ein Feld mit Button an der Stelle, an der später das Bild erscheint. Auch Ausblenden und Einstellungen der Kamera sind jetzt als Buttons erkennbar.

## [0.48.0] - 2026-11-29

### Geändert
- Drucker: Die AMS wird jetzt grafisch dargestellt, ähnlich wie in der Bambu-App, mit Rollen in der Filamentfarbe, Füllstand und den Wegen zur Düse. Zum Zuordnen einer Spule das Fach antippen.

### Hinzugefuegt
- Drucker: Das gerade geladene Fach ist hervorgehoben, und die Luftfeuchte im AMS wird angezeigt, sofern der Drucker beides meldet.
- Drucker: Das Kamerabild kann auf der Drucker-Seite angezeigt werden. Bei Druckern über die Bambu Cloud gibt der Besitzer dafür unter „Kamera einrichten“ IP-Adresse und Access Code an; der Server muss den Drucker im Heimnetz erreichen. Ob dein Drucker so ein Bild liefert, zeigt sich nach dem Einrichten.

### Hinweis zum Update
- Die Datenbank bekommt beim Update zwei neue, leere Felder für die Kamera; das geschieht automatisch. Für das Kamerabild verbindet sich der Server mit dem Drucker auf Port 6000.

## [0.47.1] - 2026-11-29

### Geändert
- Drucker: Die Anleitung zum Verbinden wird ausgeblendet, sobald ein Drucker verbunden ist.

## [0.47.0] - 2026-11-29

### Hinzugefuegt
- Drucker: Beim laufenden Druck stehen jetzt auch die Restzeit und das voraussichtliche Ende, ein pausierter Druck ist als „Pausiert“ gekennzeichnet.
- Drucker: Jeder Drucker zeigt seine letzten fünf erfassten Drucke mit Name, Zeitpunkt, Spulen, Gramm und Kosten. Neue Drucke erscheinen ohne Neuladen.

## [0.46.0] - 2026-11-28

### Hinzugefuegt
- Drucke eines Druckers, der über die Bambu Cloud verbunden ist, erscheinen jetzt in der Statistik unter den Druckaufträgen, mit Name, Gramm und Kosten. FilaPilot sieht dafür kurz nach jedem Druck nach und beim Klick auf „Aus Cloud aktualisieren“. Erfasst werden erfolgreiche Drucke ab diesem Update; im AMS-Fach muss eine passende Spule zugeordnet sein.

### Geändert
- Cloud-Drucker: Der Verbrauch kommt jetzt aus dem Druckverlauf von Bambu statt aus dem AMS-Füllstand, der sich dafür zu ungenau ändert. Bei Spulen aus der Bambu Cloud wird dabei nichts zusätzlich abgezogen, weil ihr Restgewicht schon aus der Cloud kommt.

### Behoben
- Statistik: Schwankt das Restgewicht aus der Bambu Cloud, zählt das nicht mehr als Verbrauch. Eine spätere Zunahme hebt die frühere Abnahme derselben Spule wieder auf.

### Hinweis zum Update
- Die Datenbank bekommt zwei neue Spalten (Beginn der Druckerfassung je Drucker, Kennung je Druckauftrag); das Update-Skript spielt sie ohne Datenverlust ein. Die Diagnose aus 0.45.2 ist entfernt; die Protokollzeile heißt jetzt "Druckhistorie: ausgewertet" und nennt nur Anzahlen.

## [0.45.2] - 2026-11-28

### Hinweis zum Update
- Diagnose für die Verbrauchserfassung: Beim Abgleich von Hand ("Aus Cloud aktualisieren") wird zusätzlich die Druckhistorie der Bambu Cloud abgefragt und nur ihr Aufbau protokolliert (Feldnamen, Gramm, Fach, Status; Zeile "Druckhistorie: Aufbau"). Gespeichert wird nichts, in der Oberfläche ändert sich nichts.

## [0.45.1] - 2026-11-27

### Behoben
- Drucker: Die Seite aktualisiert sich jetzt von selbst. Füllstand, Material und Farbe der AMS-Fächer, die automatische Zuordnung und Änderungen anderer Benutzer erscheinen ohne Neuladen; beim Druck steht auch der Fortschritt in Prozent dabei.
- Drucker: Reißt die Verbindung zu einem Drucker ab, zeigt die Seite das jetzt an, statt weiter „Verbunden“ zu melden.
- Nach Abmelden und erneutem Anmelden kommen die Live-Meldungen wieder an, ohne die Seite neu zu laden.

## [0.45.0] - 2026-11-25

### Hinzugefuegt
- Drucker, AMS: Bei jedem Fach stehen jetzt Material und Farbe, die der Drucker meldet. So findest du leichter die passende Spule.
- Drucker, AMS: Beim Bambu-Abgleich werden die Spulen den Fächern jetzt automatisch zugeordnet (Kennzeichen „auto“), wenn die Bambu Cloud das Fach nennt und der Drucker dort dasselbe Material und eine passende Farbe meldet. Eine selbst gewählte Spule wird nie überschrieben, während eines Drucks ändert sich nichts. Nach einem Spulenwechsel passt sich die Zuordnung mit dem nächsten Abgleich an.

### Geändert
- Bambu-Abgleich: Hat eine Spule in FilaPilot noch keine Notiz, bekommt sie die Notiz aus der Bambu-App. Eine vorhandene Notiz wird nie überschrieben. Löschst du eine Notiz nur in FilaPilot, kommt sie beim nächsten Abgleich zurück.

### Behoben
- Drucker: Die externe Spule zeigt nicht mehr „0 %“, wenn der Drucker den Füllstand gar nicht kennt.

### Hinweis zum Update
- Schema: `AmsSlotAssignment.autoAssigned` kommt neu hinzu (vorhandene Zuordnungen gelten als von Hand gewählt); das Update-Skript legt es ohne Datenverlust an.

## [0.44.0] - 2026-11-25

### Hinzugefuegt
- Drucker: Ein Drucker lässt sich jetzt über die Bambu Cloud verbinden, ohne den LAN-Modus und ohne IP-Adresse und Access Code. Dafür braucht das Lager eine gemerkte Bambu-Verbindung (Spulen → Aus Bambu-Cloud importieren). Die Verbindung zur echten Bambu Cloud ist noch nicht mit einem echten Drucker geprüft.
- Drucker: Besitzer können bei einem vorhandenen Drucker die Verbindung ändern (Knopf „Verbindung ändern“), zum Beispiel von lokal auf die Bambu Cloud. Die Zuordnung der AMS-Fächer bleibt erhalten.
- Drucker: Kann ein Cloud-Drucker nicht verbinden, zeigt die Karte den Grund (keine Bambu-Verbindung im Lager oder Anmeldung abgelaufen).

### Behoben
- Drucker: Nach dem Verbinden fragt FilaPilot jetzt den vollständigen Stand ab, und kurze Teil-Meldungen des Druckers leeren die AMS-Anzeige nicht mehr (betrifft vor allem die Modelle P1 und A1).

### Hinweis zum Update
- Schema: `Printer.connectionMode` kommt neu hinzu, `Printer.ipAddress` und `Printer.accessCode` werden optional; das Update-Skript (`prisma db push`) ändert das ohne Datenverlust. Bestehende Drucker bleiben lokal verbunden.
- Der Server braucht für Cloud-Drucker ausgehende Verbindungen zu Port 8883 (us.mqtt.bambulab.com).
- Zur Fehlersuche protokolliert der Server beim Bambu-Abgleich die Feldnamen der Spulenliste (keine Inhalte).

## [0.43.0] - 2026-11-24

### Hinzugefuegt
- Dashboard, "Braucht Aufmerksamkeit": Admins sehen jetzt auch, wenn die nächtliche automatische Sicherung fehlgeschlagen ist, mit dem Grund. Der Hinweis verschwindet, sobald wieder eine Sicherung gelingt.
- Drucker: Ein Drucker lässt sich jetzt in ein anderes Lager verschieben (Knopf „In anderes Lager verschieben“ an der Drucker-Karte, nur für Besitzer beider Lager). Der Auftragsverlauf zieht mit um; die Zuordnung der Spulen zu den AMS-Fächern wird dabei geleert, weil sie zu Spulen des alten Lagers gehört.
- Drucker, AMS: Hängen mehrere AMS-Einheiten in Reihe an einem Drucker, zeigt FilaPilot jetzt alle (bis zu vier, beschriftet z. B. „AMS 2 · Slot 1“) und bucht den Verbrauch für jedes Fach. Bisher wurde nur die erste AMS gelesen. An einem echten Drucker mit mehreren AMS ist das noch nicht geprüft.
- Bambu-Import: Die Notiz, die du in der Bambu-App an einer Spule hinterlegt hast, wird beim Anlegen der Spule übernommen. Später in Bambu geänderte Notizen überschreiben nie die Notiz in FilaPilot.
- Änderungsverlauf: Er gibt es jetzt auch auf Englisch. Bei englischer Oberfläche erscheinen die englischen Texte.
- Spoolman-Import: Spulen, die in Spoolman archiviert sind (zum Beispiel aufgebraucht), kommen auch in FilaPilot archiviert an und tauchen nicht mehr als „fast leer“ im Bestand auf.

### Geändert
- Benutzer löschen: Ein Benutzer, der in einem Lager der einzige Besitzer ist, kann nicht mehr gelöscht werden. Die Meldung nennt die betroffenen Lager; zuerst einen anderen Besitzer festlegen oder das Lager löschen. So bleibt nie ein Lager ohne Besitzer zurück.

### Behoben
- Spoolman-Import: Eine Spule mit einem sehr langen Kommentar (über 500 Zeichen) wurde komplett übersprungen. Der Kommentar wird jetzt gekürzt, die Spule kommt an.

### Hinweis zum Update
- Schema: `Settings.lastBackupFailedAt` und `Settings.lastBackupFailureReason` (beide optional) kommen neu hinzu; das Update-Skript (`prisma db push`) legt sie ohne Datenverlust an. Neue Route `GET /api/settings/backups/last-failure` (nur Admin).
- AMS-Slot-Indizes: Fach = Einheit × 4 + Kammer (0–15, extern weiter 254); bestehende Zuordnungen der ersten AMS (0–3) bleiben gültig.
- `CHANGELOG.en.md` ist neu; das Frontend-Dockerfile kopiert sie mit, und ein Test verlangt für jede Version mit sichtbaren Punkten einen englischen Eintrag.

## [0.42.1] - 2026-11-23

### Sicherheit
- Mehrere Bausteine, auf denen FilaPilot aufbaut, wurden auf den aktuellen Stand gebracht, weil für ältere Versionen Sicherheitslücken bekannt waren (E-Mail-Versand, Prüfung von Eingaben, Webserver-Framework und einzelne Hilfsbibliotheken). Am Aussehen und an der Bedienung ändert sich nichts.

### Hinweis zum Update
- Abhängigkeiten: nodemailer 6 → 10, zod 3 → 4, express/body-parser/qs/ip-address auf die gepatchten Versionen; `uuid` wird für exceljs per `overrides` in `pnpm-workspace.yaml` auf 11.x gehoben. `pnpm audit --prod` meldet danach keine Lücke mehr. Kein Schema-Update nötig.
- Zod 4 wendet `default()` auch nach `partial()` an; das Spulen-Änderungsschema ist deshalb von den Standardwerten des Anlegen-Schemas getrennt (sonst hätte ein Ändern ohne Notiz usw. die gespeicherten Werte zurückgesetzt).

## [0.42.0] - 2026-11-22

### Hinzugefuegt
- Dashboard, "Braucht Aufmerksamkeit": Hier steht jetzt auch, wenn bei der Sicherung oder der Bambu-Cloud etwas nicht stimmt. Admins sehen einen Hinweis, wenn die automatische Sicherung eingeschaltet ist, aber keine Sicherung existiert oder die letzte älter als anderthalb Tage ist. Bei einem Lager mit gemerkter Bambu-Cloud-Verbindung erscheint ein Hinweis, wenn der letzte Abgleich fehlgeschlagen ist (mit dem Grund), die Anmeldung abgelaufen ist oder in den nächsten drei Tagen abläuft. Ein Klick führt zu den Einstellungen bzw. zu den Spulen.

### Geändert
- Jede Spule und jeder Drucker gehört jetzt in der Datenbank zwingend zu einem Lager (bisher war das nur im Programm sichergestellt). Im Alltag ändert sich nichts.
- Sicherungen aus der Zeit vor den Lagern (vor Version 0.13.0, September 2026) lassen sich nicht mehr wiederherstellen. Die App meldet das sofort, bevor etwas verändert wird. Alle neueren Sicherungen funktionieren wie bisher.

### Hinweis zum Update
- Schema: `Spool.inventoryId` und `Printer.inventoryId` sind jetzt Pflichtfelder (NOT NULL). Das Update-Skript gleicht das ohne Rückfrage ab, solange keine Spule und kein Drucker ohne Lager existiert; das ist seit 0.13.0 durch das Hauptlager beim Start sichergestellt (mit dem Release-Gate `scripts/check-schema-upgrade.sh` gegen 0.41.1 geprüft). Gäbe es doch lagerlose Zeilen, bricht `prisma db push` ab, ohne neu zu starten. Dann einmalig `UPDATE spools SET "inventoryId" = (SELECT id FROM inventories ORDER BY "createdAt" LIMIT 1) WHERE "inventoryId" IS NULL;` und dasselbe für `printers` ausführen und das Update-Skript erneut starten.
- Frische Installation: Das Backend legt das Datenbank-Schema beim ersten Start selbst an (nur in einer komplett leeren Datenbank). Die Aufgabe „Datenbank anlegen“ aus der Installationsanleitung entfällt; eine bereits vorhandene Aufgabe schadet nicht.

## [0.41.1] - 2026-11-19

### Sicherheit
- Der Webserver, der die Oberfläche ausliefert (nginx), wurde auf Version 1.31.9 aktualisiert. Sie schließt mehrere bekannte Sicherheitslücken vom 18.11.2026. Für diese Installation bestand nach unserer Prüfung kein konkretes Risiko, weil die betroffenen Funktionen nicht verwendet werden.

### Hinweis zum Update
- Der Frontend-Container wird neu gebaut (`docker compose build`, macht das Update-Skript); danach ist nichts weiter zu tun. Das nginx-Basisimage ist jetzt auf Version 1.31.9 mit fester Prüfsumme festgelegt (`packages/frontend/Dockerfile`). `docker compose build --pull` holt dafür keine neueren Versionen mehr; künftige nginx-Updates erfordern, Tag und Prüfsumme dort von Hand anzupassen.

## [0.41.0] - 2026-11-18

### Geändert
- Spulen: „Angefangene“ und „Ungeöffnete“ stehen jetzt als zwei Tabs nebeneinander (zuerst die angefangenen), statt als zwei lange Abschnitte untereinander. Ein Klick auf den Tab zeigt darunter nur die Spulen dieser Gruppe, mit Anzahl und Gesamtgewicht rechts in der Leiste. Die Seiteneinteilung zählt je Tab. Gibt es nur eine der beiden Gruppen, erscheint wie bisher keine Tab-Leiste.

## [0.40.0] - 2026-11-17

### Geändert
- Spulen, Listenansicht: Die Angaben, die man bisher erst durch Aufklappen sah (Düse, Bett, Restlänge, Kaufpreis, Datum, Notiz, Zusatzfelder), stehen jetzt klein und kompakt in einer Zeile direkt unter jeder Spule. Angaben ohne Wert (z.B. kein Preis, keine Notiz) werden einfach weggelassen. Das Aufklappen und der Pfeil am Zeilenanfang entfallen; „Weiter sortieren nach“ oben bleibt.

## [0.39.1] - 2026-11-17

### Behoben
- Spulen, Suche: Die Suche findet jetzt auch Wörter aus der Notiz einer Spule (z.B. einen Namen oder Kaufort), nicht mehr nur Hersteller, Material, Farbe und Lagerort.

## [0.39.0] - 2026-11-05

### Hinzugefuegt
- Dashboard, "Restbestand nach Material-Typ": Ein Klick auf ein Material (z.B. PLA) klappt darunter alle Spulen dieses Materials auf, jede mit Farbe, Hersteller, Balken, Gramm und Prozent; der Balken hat die Farbe des Filaments. Ein weiterer Klick klappt die Liste wieder zu. Es können mehrere Materialien gleichzeitig offen sein; neben dem Namen steht jetzt auch, wie viele Spulen dahinterstecken.
- Statistik: Die drei Aufschlüsselungen (Verbrauch nach Material-Typ, nach Material und nach Hersteller) lassen sich genauso aufklappen. Darunter stehen die einzelnen Spulen mit Farbe, Farbbalken, Füllstand in Gramm und Prozent und dem Verbrauch; archivierte Spulen sind markiert.

## [0.38.0] - 2026-11-04

### Hinzugefuegt
- Spulen, Listenansicht: Gibt es von einem Filament (gleicher Hersteller, gleiches Material, gleiche Farbe) noch weitere Spulen, stehen sie jetzt klein unter den Knöpfen der Spule, jede mit Balken, Gramm und Prozent. So sieht man sofort, ob noch Ersatz da ist. Ein Klick auf eine dieser Zeilen springt direkt zu der Spule in der Liste und hebt sie kurz hervor, auch wenn sie auf einer anderen Seite steht oder gerade ausgefiltert ist.

## [0.37.0] - 2026-11-04

### Hinzugefuegt
- Spulen, Listenansicht: Unter der Kopfzeile steht jetzt "Weiter sortieren nach:" mit Düse, Bett, Restlänge, Preis, Gekauft am, Hinzugefügt am, Geändert am und Notiz. So lässt sich auch nach diesen Angaben auf- und absteigend sortieren, ohne vorher eine Zeile aufzuklappen. Die Liste bleibt dabei so übersichtlich wie bisher. Auch die Lieferform in der Kopfzeile ist jetzt sortierbar.

## [0.36.0] - 2026-10-23

### Hinzugefuegt
- SizzleBrothers: Beim Öffnen der Wunschliste werden Produkte und Preise automatisch aktualisiert, höchstens alle 5 Minuten. Die Liste erscheint sofort, die neuen Preise ziehen nach, sobald die Aktualisierung fertig ist.
- SizzleBrothers: Neuer Knopf "Preise aktualisieren" direkt oben auf der Seite. Er aktualisiert immer, auch innerhalb der 5 Minuten. Der Knopf im Dialog "Produkte aus dem Shop wählen" ist dafür entfallen.
- SizzleBrothers: Die Aktualisierung zeigt ihren Fortschritt. Am Computer erscheint eine Karte mit den drei Schritten (Shop abfragen, Produkte auswerten, Preise speichern) und den vergangenen Sekunden, am Handy eine kleine Marke neben dem Knopf; ein Tipp darauf zeigt die Einzelheiten. Dauert es länger als 8 Sekunden, steht dort ein Hinweis auf eine langsame Verbindung, und die Liste bleibt in der Zwischenzeit mit dem alten Stand benutzbar.
- SizzleBrothers: Eine laufende Aktualisierung lässt sich mit "Abbrechen" beenden, zum Beispiel bei schlechter Internetverbindung. Dabei bleibt alles unverändert; danach gibt es "Erneut versuchen". Kann der Shop nicht erreicht werden, steht das mit dem letzten bekannten Stand dabei.

## [0.35.0] - 2026-10-23

### Hinzugefuegt
- SizzleBrothers-Bestellliste: Neues Feld "Rabatt in %" für die ganze Bestellung, zusätzlich zu "Rabatt in €". Der Prozent-Rabatt wird von der Ware abgezogen (auf ganze Cent gerundet) und zusammen mit Versand und dem Rabatt in Euro nach Warenwert auf die Personen verteilt. Eingabe mit Komma oder Punkt, zum Beispiel 7,5. Die Übersicht in Bestellliste und Abrechnung zeigt Ware, Versand und alle Rabatte zusammen.

### Hinweis zum Update
- Neue Spalte `discountBp` in `sizzle_order_costs`; das Update-Skript gleicht das Schema ab, bestehende Werte bleiben unverändert (0 %).

## [0.34.0] - 2026-10-21

### Hinzugefuegt
- SizzleBrothers-Bestellliste: Neue Felder "Versand" und "Rabatt" für die ganze Bestellung. Beide Beträge werden in der Abrechnung nach Warenwert auf die Personen verteilt, bis auf den Cent genau. In der Abrechnung steht pro Person der Anteil an Versand und Rabatt, dazu eine Übersicht mit Ware, Versand, Rabatt und Summe. CSV-Datei und Text zum Kopieren enthalten den Anteil ebenfalls. Wer einen prozentualen Rabatt hat, trägt ihn weiterhin über den Preis je Position ein.
- SizzleBrothers: Mit "Erledigte entfernen" werden Versand und Rabatt zurückgesetzt, sobald nichts mehr in der Bestellliste steht, damit sie nicht in die nächste Bestellung rutschen.

### Hinweis zum Update
- Neue Tabelle `sizzle_order_costs`; das Update-Skript gleicht das Schema ab.

## [0.33.1] - 2026-10-21

### Behoben
- Handy: Die untere Menüleiste ist mit allen Bereichen übersichtlich geblieben. Die Beschriftungen sind kürzer ("Start", "Wünsche", "Sizzle", "Optionen") und laufen nicht mehr ineinander, auch auf schmalen Handys.
- SizzleBrothers: Auf der Sizzle-Seite erscheint oben am Handy nicht mehr die Lager-Auswahl, weil sie dort nichts bewirkt. Die Reiter "Wunschliste", "Bestellliste" und "Abrechnung" passen jetzt auch auf sehr schmale Bildschirme.

## [0.33.0] - 2026-10-21

### Hinzugefuegt
- SizzleBrothers-Wunschliste: Neuer Bereich "SizzleBrothers" für eine gemeinsame Sammelbestellung aus dem Shop sizzlebrothers.de. Über "Produkte aus dem Shop wählen" lassen sich alle Produkte des Shops auswählen, mit kleinem Bild, Varianten (zum Beispiel 250 ml oder 500 ml), Preis und Menge; eine Suche und ein Filter nach Produktart helfen beim Finden. Auf der Wunschliste erscheinen die Produkte mit Bild, und jeder sieht, wer was möchte.
- SizzleBrothers-Bestellliste: Auf der Wunschliste lassen sich Produkte in die Bestellliste haken. Dort sind gleiche Produkte mehrerer Personen zusammengefasst. Der Preis kommt zunächst aus dem Shop und lässt sich ändern, zum Beispiel wegen eines Rabatts; dieser Preis ist dann für die Abrechnung maßgeblich, auch wenn sich der Preis im Shop später ändert.
- SizzleBrothers-Abrechnung: Zeigt, was jede Person zahlen muss, und lässt sich als CSV-Datei speichern (für Excel) oder als Text kopieren, zum Beispiel für den Messenger.
- Aktuelle Preise und Produkte: Die Produkte und Preise des Shops werden automatisch mehrmals am Tag mit dem Shop abgeglichen. Mit "Preise aktualisieren" im Auswahldialog geht das auch sofort; neue Produkte erscheinen dann gleich, nicht mehr angebotene Produkte verschwinden aus der Auswahl, bestehende Wünsche bleiben erhalten.
- Freigaben pro Benutzer: In den Einstellungen unter "Benutzer" lässt sich für jedes Konto festlegen, ob es die Filamentverwaltung und/oder die SizzleBrothers-Wunschliste sehen darf. Ohne Freigabe fehlen die Menüpunkte, und der Zugriff ist auch direkt nicht möglich. Das eigene Konto und die Einstellungen sind immer erreichbar.
- Super-Admin: Ein Super-Admin sieht immer beides und ist der Einzige, der Freigaben ändern und Super-Admins ernennen darf. Andere Admins können Konten von Super-Admins weder ändern noch löschen noch deren Passwort zurücksetzen. Es gibt immer mindestens einen Super-Admin.

### Geändert
- Neue Benutzer erhalten standardmäßig die Filamentverwaltung, aber nicht die SizzleBrothers-Wunschliste. Bestehende Konten behalten die Filamentverwaltung.

### Hinweis zum Update
- Neue Tabellen `sizzle_products` und `sizzle_wishes` sowie neue Felder am Benutzer (`isSuperAdmin`, `canUseFilament`, `canUseSizzle`); das Update-Skript gleicht das Schema ab. Gibt es danach noch keinen Super-Admin, wird beim Start der älteste Admin dazu ernannt (auf einer bestehenden Instanz also das zuerst eingerichtete Konto) und kann unter Einstellungen → Benutzer weitere Super-Admins ernennen und die Sizzle-Freigabe vergeben. Der Server braucht für den Katalog ausgehenden Internetzugriff auf sizzlebrothers.de (HTTPS); fehlt er, bleibt der Katalog leer bzw. auf dem letzten Stand und die Auswahl zeigt eine Fehlermeldung.

## [0.32.0] - 2026-10-20

### Hinzugefuegt
- Spulen: Ungeöffnete Spulen zeigen jetzt als eigenes Symbol, ob es sich um "Filament mit Spule" (Spule mit Flansch und Nabe) oder um eine "Nachfüllung" (Filamentrolle ohne Spule in einem Pfeilkreis) handelt. Die Spule ist dezent grün, die Nachfüllung dezent rot. Ein Mouseover zeigt den Text, auf dem Handy zeigt ein Tippen auf das Symbol den Namen in einer kleinen Sprechblase über dem Symbol, die nach ein paar Sekunden oder beim Tippen daneben wieder verschwindet. In der Liste gibt es dafür eine neue Spalte "Lieferform" zwischen Hersteller und Restgewicht, in den Kacheln sitzt das Symbol unten links auf der Farbfläche, in Standard und Kompakt neben der Gewichtsangabe bzw. der Pille.

### Geändert
- Spulen: Die Pille bei ungeöffneten Spulen zeigt nur noch "Ungeöffnet". Die Lieferform steht jetzt im Symbol daneben.
- Update-Hinweis: Wenn eine neue Version bereitsteht, erscheint jetzt eine blaue Leiste oben über die ganze Breite (auch auf der Anmeldeseite) mit dem Knopf "Aktualisieren". Die App prüft jetzt zuverlässiger auf neue Versionen: beim Öffnen und Neuladen, wenn du in den Tab zurückkehrst und nach einer Neuverbindung zum Server. Der Knopf lädt die neue Version zuverlässig, auch in Safari. Die englischen Texte lauten jetzt "A new version is ready. Please refresh to use the current version." und "Refresh".

### Hinweis zum Update
- Rein technisch: Die nginx-Konfiguration des Frontends liefert `workbox-*.js` jetzt ebenfalls mit `Cache-Control: no-cache` und `/assets/` dauerhaft gecacht aus, und der Service Worker übernimmt offene Seiten (`clientsClaim`) und lässt `/api/`, `/uploads/`, `/socket.io/` und PDFs aus seinem Fallback aus. Das Update-Skript baut dafür den Frontend-Container neu (`docker compose build`); danach ist nichts weiter zu tun.

## [0.31.0] - 2026-10-17

### Hinzugefuegt
- Wunschliste, Bestellliste: Zu jeder Position lässt sich der Preis je Spule eintragen (mit Komma oder Punkt). Die Summe der Zeile erscheint sofort. Ist beim Material ein Richtpreis hinterlegt, wird er als Vorschlag angeboten. Pro Hersteller lassen sich außerdem Versand und Rabatt eintragen.
- Wunschliste: Neue Ansicht "Abrechnung". Sie zeigt pro Hersteller Ware, Versand, Rabatt und Summe und pro Person, was sie zahlen muss. Versand und Rabatt werden nach Warenwert auf die Personen verteilt, bis auf den Cent genau. Fehlt bei einer Position der Preis, weist die Abrechnung darauf hin. Sie lässt sich als CSV-Datei speichern (für Excel) oder als Text kopieren, zum Beispiel für den Messenger.
- Bambu Lab: Der Katalog enthält jetzt alle Filamente des Bambu-Lab-Shops mit allen dort gelisteten Farben, zum Beispiel PLA Wood (u. a. Klassische Birke), PLA Matte mit allen 25 Farben (u. a. Aschgrau), PLA Marble, Galaxy, Sparkle, Metal, Glow, Aero, Translucent, Pure, Silk+, Silk Multi-Color, Basic Gradient, Tough+, PETG Matte, PETG-CF, TPU for AMS, TPU 85A/90A, ABS-GF, ASA-CF, PC FR, PET-CF und viele mehr. Das gilt für die Spulenverwaltung und für die Wunschliste.

### Geändert
- Wunschliste, Bestellliste: Gleiche Wünsche (gleicher Hersteller, gleiches Material, gleiche Farbe) werden zu einer Position zusammengefasst, zum Beispiel "3x Bambu Lab TPU Schwarz" mit dem Hinweis, wer wie viele möchte. Auswählen, Status und Preis gelten für die ganze Position. Bearbeiten und Löschen geht weiter einzeln pro Wunsch.
- Wunschliste: Beim Hinzufügen eines neuen Wunsches ist der Hersteller jetzt vorbelegt, und zwar mit dem Standard-Hersteller aus den Einstellungen (derselbe wie bei "Neue Spule"). Er lässt sich jederzeit ändern oder auf "Beliebiger Hersteller" stellen. Nach dem Speichern steht wieder der Standard-Hersteller im Formular.
- Wunschliste und Spulen: Die Farbnamen von Bambu Lab entsprechen jetzt den Namen im Shop. Bereits angelegte Spulen behalten ihren Farbnamen. Beim Import vom Drucker bekommt dadurch zum Beispiel eine weiße PLA-Basic-Spule den Namen "Jade-Weiß" statt "Weiß".

### Behoben
- Spulen: Wer im Formular Hersteller oder Material wechselt, behält keine Farbe mehr, die das neue Material gar nicht anbietet (zum Beispiel "Grau" bei PLA Matte). Eigene, von Hand getippte Farben bleiben erhalten.

### Hinweis zum Update
- Rein technisch: Neue Spalte `unitPriceCents` an der Wunschliste und neue Tabelle `wishlist_order_costs` (Versand und Rabatt je Hersteller). Das Update-Skript legt beides per Schema-Abgleich an. Neue Routen `GET /api/wishlist/costs` und `PUT /api/wishlist/costs/:manufacturerId`; `PATCH /api/wishlist/bulk` nimmt zusätzlich `unitPriceCents`. Die Katalogversion steigt auf 6, die neuen Bambu-Lab-Materialien werden beim nächsten Start nachgetragen (Preise bleiben leer, bestehende Materialien bleiben unberührt).

## [0.30.0] - 2026-10-17

### Hinzugefuegt
- Wunschliste: Neue Ansicht "Bestellliste" für die Sammelbestellung. Sie zeigt die Wünsche von allen, nach Hersteller sortiert. Mit dem Haken wählst du aus, was wirklich bestellt wird, und kannst es jederzeit wieder abwählen. Pro Hersteller gibt es "Alle wählen" und "Auswahl aufheben" sowie die Summe der ausgewählten Spulen. "Nur Ausgewählte zeigen" blendet den Rest aus.
- Wunschliste: Pro Hersteller lässt sich die Auswahl mit einem Klick als "bestellt" oder "erledigt" markieren. Der Status gilt in der Bestellliste und in der Wunschliste gleichzeitig. Wünsche, die in der Bestellliste stehen, sind in der Wunschliste gekennzeichnet.
- Wunschliste: Suche und Filter nach Status, Hersteller, Material und Person, die den Wunsch hinzugefügt hat. Sie wirken in der Wunschliste und in der Bestellliste.

### Geändert
- Wunschliste: Die Menge wird jetzt immer angezeigt, auch bei einer einzelnen Spule ("1x").
- Wunschliste: Auf dem Handy bricht der Status unter den Titel um, statt den Titel zusammenzuquetschen.

### Hinweis zum Update
- Rein technisch: Neue Spalte `inOrder` an der Wunschliste (Standard "nicht ausgewählt", bestehende Einträge bleiben unverändert); das Update-Skript legt sie per Schema-Abgleich an. Neue Route `PATCH /api/wishlist/bulk`.

## [0.29.2] - 2026-10-10

### Geändert
- Spulen: "Spulen pro Seite" wird jetzt ebenfalls pro Gerät gemerkt statt pro Benutzer, genau wie die Ansicht. Das Handy kann so zum Beispiel 12 pro Seite zeigen, während der Desktop alle anzeigt. Auf einem Gerät, auf dem du noch nichts gewählt hast, gilt der Standardwert.

## [0.29.1] - 2026-10-10

### Geändert
- Spulen: Die gewählte Ansicht (Standard, Kompakt, Liste, Farbkacheln) wird jetzt pro Gerät gemerkt statt pro Benutzer. iPhone und Desktop können also unterschiedliche Ansichten haben. Beim ersten Öffnen auf einem Gerät startet ein schmaler Bildschirm in "Kompakt", ein breiter in "Standard"; "Spulen pro Seite" gilt weiterhin für das ganze Konto.

## [0.29.0] - 2026-10-10

### Hinzugefuegt
- Wunschliste: Zu jedem Wunsch lässt sich jetzt eine Farbe auswählen. Das Auswahlfeld "Farbe" bietet die Farben des gewählten Herstellers und Materials an (wie beim Anlegen einer Spule) und ergänzt den Titel. Die Farbe erscheint mit Farbpunkt in der Liste.
- Wunschliste: "Zur Wunschliste" an einer Spule übernimmt jetzt auch deren Farbe.

### Geändert
- Spulen: Die Auswahl "Spulen pro Seite" steht jetzt oben bei den Filtern statt ganz unten unter der Liste.
- Spulen, Listenansicht: Die Liste passt jetzt auf den Bildschirm und muss nicht mehr seitlich gescrollt werden. Sie zeigt nur noch Farbe, Hersteller und Material, Restgewicht, Lagerort und Status. Ein Klick auf die Zeile (oder den Pfeil links) klappt alles Weitere auf: Temperaturen, Restlänge, Preis, Daten, Lieferform, Notiz und Zusatzfelder. Der Pfeil in der Kopfzeile klappt alle auf einmal auf oder zu. Wer nach einer aufgeklappten Angabe sortieren will, klickt auf deren Überschrift.
- Spulen, Listenansicht: Neuer Umschalter "Normal / Kompakt" für die Zeilenhöhe. Die Wahl merkt sich der Browser.
- Spulen: "Zur Wunschliste" ist jetzt ein eigener Knopf (Lesezeichen) an jeder Spule statt im Drei-Punkte-Menü. Knappe Spulen (höchstens 15 % Rest) zeigen in der Liste und der Standardansicht stattdessen den Knopf "Nachbestellen". Steht eine Spule schon als offener oder bestellter Wunsch auf der Liste, ist der Knopf ausgegraut, so entsteht kein doppelter Eintrag.

### Hinweis zum Update
- Rein technisch: Neue Spalten `colorName` und `colorHex` an der Wunschliste (optional, bestehende Einträge bleiben unverändert); das Update-Skript legt sie per Schema-Abgleich an.

## [0.28.0] - 2026-10-09

### Behoben
- Bereits aus der Bambu-Cloud importierte Spulen bekommen beim Update einmalig den richtigen Farbnamen (z. B. ein helles Grün hieß fälschlich "Grau"). Geändert werden nur Namen, die der Import selbst vergeben hatte; von Hand geänderte Namen bleiben unberührt. Jede Umbenennung steht im Änderungsprotokoll der Spule.

### Hinzugefuegt
- Bambu Lab PETG Basic: Farbe "Natur" in den Farbknöpfen (der Farbwert ist geschätzt, der Shop hat dafür kein Farbmuster).

### Hinweis zum Update
- Rein technisch: Die Entwicklungs-Tests, die /bin/bash oder tar brauchen, werden auf Windows übersprungen statt als Fehler zu erscheinen. Auf der Synology laufen sie unverändert.

## [0.27.1] - 2026-10-09

### Behoben
- Installierte App auf dem iPhone (iOS 26/27): Der obere Rand unter der Statusleiste sah verwischt aus. Es gibt jetzt einen unsichtbaren Streifen am oberen Rand, der iOS einen festen Bezugspunkt mit der Seitenfarbe gibt. Nach dem Update die App einmal komplett schließen (im App-Umschalter nach oben wischen) und neu öffnen. Ob der Rand damit wirklich scharf wird, lässt sich nur auf einem echten iPhone mit iOS 27 prüfen - im Browser oder Simulator ist der Effekt nicht nachzustellen. Hilft es dort nicht, melden.

## [0.27.0] - 2026-10-04

### Hinzugefuegt
- Spulen: Neuer Knopf "Mehrere Spulen" zum schnellen Anlegen vieler Spulen auf einmal. Hersteller und Material wählen, die Farben anklicken (jeder Klick fügt eine Spule zur Liste hinzu, mehrfaches Klicken zählt hoch, mit +/− lässt sich die Anzahl ändern) und alles mit einem Klick anlegen. Man kann zwischendurch Material oder Lieferform wechseln; der Preis wird je Material und Lieferform vorgeschlagen und lässt sich in der Liste ändern. Lagerort und "schon angebrochen" gelten für alle Spulen.
- Bambu Lab PETG Basic und PETG Translucent haben jetzt eigene Farblisten (Namen aus dem Bambu-Lab-Shop) in den Farbknöpfen.

## [0.26.1] - 2026-10-04

### Behoben
- Bambu-Import und automatischer Abgleich: Farben bekommen jetzt den passenden Namen. Vorher wurde z. B. ein helles Grün als "Grau" benannt, weil nur nach ähnlichen Zahlenwerten statt nach dem Farbeindruck gesucht wurde. Neu: der Name wird wie das menschliche Auge die Farbe sieht gewählt, die Liste kennt zusätzlich Hellgrün, Dunkelgrün, Hellblau, Hellgrau, Dunkelgrau, Magenta und Dunkelrot, und passt der Farbwert genau zu einer bekannten Farbe des Herstellers (z. B. Bambu Lab PLA Basic "Bambu-Grün"), wird dessen Name übernommen. Schon angelegte Spulen behalten ihren Namen und lassen sich bei Bedarf in der Spule ändern.

## [0.26.0] - 2026-10-04

### Hinzugefuegt
- Neue Spule: Der Kaufpreis wird jetzt vorgeschlagen. Zuerst gilt der zuletzt eingetragene Preis für dasselbe Material desselben Herstellers (die Farbe spielt keine Rolle, auch aufgebrauchte Spulen zählen), sonst der Richtpreis des Materials. Ein von Hand geänderter Preis bleibt unverändert.
- Spulen haben eine Lieferform: "Filament mit Spule" oder "Nachfüllung". Sie lässt sich bei noch nicht angebrochenen Spulen im Formular wählen und steht in der Liste (neue sortierbare Spalte "Lieferform"), auf den Karten ("Ungeöffnet · Nachfüllung") und im Excel-/CSV-Export. Nachfüllung und Spule bekommen je einen eigenen Preisvorschlag.
- Einstellungen → Filamente: Materialien haben zwei Richtpreise (mit Spule / Nachfüllung). Für Bambu Lab sind die günstigsten Staffelpreise (ab 10 Spulen) aus dem Bambu-Lab-Shop vom 4. Oktober 2026 hinterlegt, z. B. PLA Basic 11,99 € mit Spule und 10,19 € Nachfüllung, PETG Basic 11,39 € / 9,59 €. Neu im Katalog: Bambu Lab PETG Basic und PETG Translucent.

### Hinweis zum Update
- Das Update ergänzt zwei Spalten für die Richtpreise im Material und eine Spalte "Nachfüllung" bei den Spulen (alle bestehenden Spulen gelten als "mit Spule"). Dabei geht nichts verloren. Beim ersten Start tragen die mitgelieferten Vorlagen die Bambu-Lab-Richtpreise bei bestehenden Materialien nach, aber nur, wenn dort noch gar kein Preis steht - eigene Preise werden nie überschrieben.

## [0.25.1] - 2026-10-04

### Behoben
- Bambu-Import und automatischer Abgleich: Leere Einträge ohne Materialangabe (in Bambu Studio nur als "Bambu Lab" mit 0 g sichtbar) werden nicht mehr als Spule mit dem Material "Filament" angelegt, sondern übersprungen. Eine bereits so angelegte Spule wird beim nächsten Abgleich archiviert.

## [0.25.0] - 2026-10-04

### Hinzugefuegt
- Spulen-Liste: Ein Klick auf eine Spaltenüberschrift sortiert die ganze Liste nach dieser Spalte, ein weiterer Klick dreht die Reihenfolge um (auf- und absteigend). Spulen ohne Eintrag (z. B. ohne Preis oder Lagerort) stehen immer am Ende. Die Auswahl "Sortieren nach" in der Suche setzt die Sortierung wieder zurück.

## [0.24.0] - 2026-10-01

### Hinzugefuegt
- Spulen-Liste: neue Spalte "Geändert am" zeigt, wann eine Spule zuletzt bearbeitet wurde - manuell oder durch den automatischen Bambu-Cloud-Abgleich/Druckverbrauch, aber nur wenn sich dabei wirklich etwas geändert hat. Ohne bisherige Änderung wird das Hinzufüge-Datum gezeigt. Beide Datumsspalten zeigen jetzt auch die Uhrzeit. Neuer Filter "Geändert am" (von/bis) in der Spulen-Suche.

## [0.23.2] - 2026-10-01

### Behoben
- Spulen-Formular: Nach Wahl eines Herstellers mit eigenen Markennamen (z. B. Bambu Lab "PLA Basic") tauchten im Material-Dropdown zusätzlich fremde generische Einträge auf (z. B. ein allgemeines "PLA", das dieser Hersteller so gar nicht führt). Es werden jetzt nur noch die eigenen Produkte des Herstellers gezeigt; die allgemeine Liste erscheint nur noch, wenn der Hersteller gar kein eigenes Material hat.

## [0.23.1] - 2026-10-01

### Behoben
- Bambu-Cloud-Import/-Abgleich: Eine schon im Bestand vorhandene, ungeöffnete Spule wurde nicht erkannt und stattdessen doppelt angelegt, wenn ihr von Hand eingetragener Farbwert nur minimal vom tatsächlich gemeldeten Wert abwich (z. B. "Weiß" als `#FFFFFF` statt des von der Cloud gemeldeten `#F5F5F0`). Die automatische Zuordnung erkennt jetzt auch sehr ähnliche Farben als gleich.

## [0.23.0] - 2026-09-30

### Hinzugefuegt
- Die Farb-Auswahlknöpfe im Spulen-Formular zeigen jetzt die echten Farbnamen des jeweiligen Herstellers und Materials (z. B. Bambu Lab PLA Basic "Jade-Weiß" statt nur "Weiß") statt einer allgemeinen Liste.
- Einstellungen → Filamente: neuer "Standard-Hersteller", der beim Anlegen einer neuen Spule vorausgewählt ist (im Formular jederzeit änderbar).

## [0.22.7] - 2026-09-30

### Hinzugefuegt
- Dashboard: neuer Bereich "Braucht Aufmerksamkeit" zeigt fehlgeschlagene Drucke, nicht verbundene Drucker und fast leere Spulen auf einen Blick, jeweils anklickbar zur passenden Seite.
- Dashboard: Verbrauchs-Diagramm (wie auf der Statistik-Seite) und neue Übersicht "Restbestand nach Material-Typ".

### Geändert
- Spulen-Suche und -Filter vertauscht: Die Filter sind jetzt dauerhaft sichtbar, die manuelle Suche lässt sich stattdessen auf- und zuklappen.

## [0.22.6] - 2026-09-29

### Behoben
- Die Titelzeile oben zeigte auf der Wunschlisten-Seite fälschlich "Dashboard" statt "Wunschliste".
- Die Listenansicht der Spulen konnte bei schmaleren Fenstern (z. B. 1024 px) die ganze Seite statt nur die Tabelle selbst zum seitlichen Scrollen bringen.

## [0.22.5] - 2026-09-29

### Sicherheit
- Beim Erstellen einer Sicherung wurden Befehle an das Betriebssystem seit jeher über eine Shell zusammengebaut; ein bösartiger oder gekaperter Admin-Zugang hätte darüber eigene Befehle auf dem Server einschleusen können. Läuft jetzt ohne Shell, kann also nicht mehr missbraucht werden.

### Hinweis zum Update
- Kleinere Abhängigkeiten aktualisiert (prettier, socket.io, socket.io-client, supertest, typescript-eslint) - rein technisch, kein sichtbarer Effekt.
- Eine falsch geschriebene Abschnitts-Überschrift ("Hinzugefügt" mit Umlaut statt "Hinzugefuegt") in der 0.22.3-Zeile dieser Datei behoben - dadurch wäre 0.22.3 im Änderungsverlauf der App unsichtbar geblieben.

## [0.22.4] - 2026-09-29

### Geändert
- Der Restgewicht-Prozentwert wird jetzt in allen vier Ansichten (Standard, Kompakt, Liste, Farbkacheln) angezeigt, nicht nur in zweien.
- Der Filter "Restgewicht in %" nutzt jetzt gleichmäßige 10-%-Schritte (10 bis 90) statt unregelmäßiger Stufen.
- Bessere Lesbarkeit von grauem Hinweistext (z. B. Hersteller, Hex-Codes) durch dunkleren Kontrast.
- Die Hersteller-/Material-Liste in den Einstellungen richtet "Bearbeiten/Löschen" jetzt rechtsbündig aus, statt direkt am Namen zu kleben.
- Kurze Zahlenfelder in den System-Einstellungen sind nicht mehr unnötig breit gestreckt.
- Das Drei-Punkte-Menü einer Spule hat jetzt eine etwas größere Klickfläche.
- Dialoge auf dem Smartphone verdunkeln den Hintergrund (inkl. der unteren Navigationsleiste) jetzt deutlicher.

### Behoben
- Auf dem Smartphone wurden die Menüpunkte "Wunschliste" und "Einstellungen" unten abgeschnitten ("Wunschli…") statt vollständig angezeigt.
- Die Überschrift "Filament-Bestand" quetschte sich auf dem Smartphone neben die Buttons und brach mitten im Wort um.

## [0.22.3] - 2026-09-29

### Hinzugefuegt
- Neuer Filter "Restgewicht in %": zeigt nur Spulen mit höchstens der ausgewählten Prozentzahl vom Ursprungsgewicht (10/15/20/25/30/50/75 %).

### Geändert
- Die Standardansicht zeigt jetzt wie die Listenansicht den Restgewicht-Prozentwert direkt neben der Gramm-Angabe.

## [0.22.2] - 2026-09-29

### Hinweis zum Update
- `scripts/update-synology.sh` gegen einen seltenen Sonderfall abgesichert: Das Skript aktualisiert sich selbst per `git pull`, während es noch läuft. Der eigentliche Ablauf (bauen, Datenbank abgleichen, neu starten) steckt jetzt in einer Funktion, die vor dem `git pull` vollständig eingelesen wird - dadurch läuft immer konsistent eine Version durch, nie eine Mischung aus alt und neu. Kein Eingriff nötig, betrifft nur das Update-Skript selbst.

## [0.22.1] - 2026-09-29

### Behoben
- Der Server startete seit 0.22.0 nicht mehr (Absturz direkt beim Start), weil eine für den Sicherungs-Versions-Hinweis benötigte Datei im fertig gebauten Programm fehlte. Betroffene Installationen kamen dadurch komplett nicht mehr hoch (auch Anmeldung und E-Mail-Versand liefen nicht).

### Hinweis zum Update
- Fehler im Produktions-Docker-Image von 0.22.0 (`packages/backend/Dockerfile` kopierte die Root-`package.json` nicht in den finalen Image-Stand, obwohl `lib/appVersion.ts` sie zur Laufzeit liest - `ENOENT: /app/package.json`, Absturzschleife). Betrifft nur Installationen, die 0.22.0 bereits gebaut haben; Neubauen mit diesem Stand behebt es. Vor dem Update-Skript geprüft: `docker compose exec -T backend node_modules/.bin/prisma db push` ist weiterhin sicher und idempotent auszuführen.

## [0.22.0] - 2026-09-28

### Hinzugefuegt
- Neu angelegte Spulen gelten jetzt standardmäßig als "ungeöffnet", bis sie tatsächlich benutzt werden (erste Restgewicht-Änderung, Wiegen, Druck oder AMS-Zuordnung) – oder man markiert eine Spule von Hand als geöffnet. Beim Anlegen lässt sich das mit "Diese Spule ist schon angebrochen" übersteuern.
- Der Filament-Bestand zeigt "Ungeöffnet" und "Angefangen" jetzt als zwei getrennte Abschnitte mit Anzahl und Gesamtgewicht, dazu einen neuen Filter "Nur ungeöffnete" und eine Kachel auf Dashboard und Statistik.
- Beim Import aus der Bambu-Cloud erkennt die Vorschau jetzt, wenn eine "neue" Spule vermutlich schon als ungeöffnete Spule im eigenen Bestand liegt, und schlägt vor, sie zu verknüpfen statt doppelt anzulegen. Beim automatischen Bambu-Abgleich und beim Spoolman-Import passiert das bei einem eindeutigen Treffer automatisch, damit der Bestand nicht doppelt gezählt wird.
- Statistik: Der Verbrauch lässt sich jetzt zusätzlich nach Drucker aufschlüsseln, mit dem gleich langen Zeitraum davor vergleichen und als CSV-Datei exportieren.
- Sicherungen merken sich jetzt, mit welcher FilaPilot-Version sie erstellt wurden. Beim Wiederherstellen einer Sicherung aus einer anderen Version erscheint dafür ein Hinweis (nicht blockierend).

### Hinweis zum Update
- Neue Datenbank-Spalten (`Spool.openedAt`, `Settings.openedAtBackfilled`); das Update-Skript gleicht sie automatisch ab. Beim ersten Start nach dem Update markiert ein einmaliger, automatischer Nachtrag alle bestehenden Spulen anhand ihres Anlage-Datums als "geöffnet" (sonst würden sie in der neuen Ansicht fälschlich als frischer, ungeöffneter Bestand erscheinen).

## [0.21.3] - 2026-09-28

### Hinzugefuegt
- Zusatzfelder können jetzt als Pflichtfeld markiert werden – eine Spule lässt sich dann ohne einen Wert dafür nicht mehr anlegen oder ändern.
- Wunschliste: Die Auswahl aus den Hersteller-/Material-Dropdowns wird jetzt als echter Verweis gespeichert (nicht nur als Text) und in der Liste angezeigt.
- Lager-Besitzer können jetzt einen "Verlauf"-Knopf für ihr eigenes Lager öffnen und sehen darin alles, was in ihrem Lager passiert ist – bisher war das nur Admins vorbehalten.

### Behoben
- Ein Server-Neustart mitten in einem laufenden Druck ließ den automatischen Verbrauch für genau diesen Auftrag verloren gehen. Der Zwischenstand wird jetzt zusätzlich gespeichert und übersteht einen Neustart.

## [0.21.2] - 2026-09-27

### Hinzugefuegt
- Leergewicht und Wiegen: Bei jeder Spule lässt sich das Leergewicht der leeren Spule hinterlegen. Die neue Aktion "Wiegen" fragt danach nur noch das auf der Waage abgelesene Gesamtgewicht ab und errechnet das Restgewicht selbst.
- Import aus Spoolman: Neue Aktion "Aus Spoolman importieren" auf der Spulen-Seite – lädt den Export der eigenen Spoolman-Instanz als Datei, legt fehlende Hersteller/Materialien an und erkennt bereits importierte Spulen wieder.
- Der mitgelieferte Hersteller-/Material-Katalog wurde deutlich erweitert (10 neue Hersteller, rund 20 weitere Materialien).
- Material kann jetzt statt einer einzelnen Betttemperatur auch einen Bereich hinterlegen (z.B. "60–80 °C").
- Wunschliste: Neuer Knopf "Erledigte entfernen" räumt alle erledigten Einträge auf einmal auf.
- Einstellungen → Allgemein: Die Dauer, für die eine Anmeldung gültig bleibt, ist jetzt einstellbar (7–90 Tage, Standard weiterhin 30).

### Behoben
- Welche Version des Änderungsverlaufs man schon gesehen hat, wird jetzt im eigenen Konto gemerkt statt nur im Browser – der Hinweis-Knopf blinkt also nicht mehr auf jedem neuen Gerät erneut.
- Löscht ein Admin ein Zusatzfeld, werden vorhandene Werte dieses Feldes jetzt aus allen Spulen entfernt, statt unsichtbar gespeichert zu bleiben.
- Löschen einer Spule, die noch einem Drucker-AMS-Fach zugeordnet ist, schlug fehl. Das Fach wird jetzt automatisch leer, statt das Löschen zu verhindern.

## [0.21.1] - 2026-09-27

### Behoben
- Auf dem Handy überlappten sich in der Wunschliste die Beschriftungen "Hersteller" und "Material" beim Formular unlesbar. Das Formular ordnet die Felder auf schmalen Bildschirmen jetzt in zwei Spalten an.
- Die Spulen-Liste zeigte je Spule eine unübersichtliche Reihe einzelner Text-Links (Bearbeiten, Archivieren, QR-Label, Verlauf, Trocknen protokollieren, Zur Wunschliste, Löschen), die auf dem Handy und in der Listenansicht über mehrere Zeilen umbrach. Alle Ansichten zeigen die Aktionen jetzt einheitlich über ein Drei-Punkte-Menü.

### Geändert
- Die Filter der Spulen-Seite (Hersteller, Material, Farbe, Lagerort, Restgewicht, Kaufpreis, Sortierung) sind jetzt hinter einem "Filter"-Knopf eingeklappt, statt permanent fast die halbe Seite einzunehmen. Die Suche bleibt immer sichtbar.

## [0.21.0] - 2026-09-27

### Hinzugefuegt
- Trocknungs-Protokoll: Bei jeder Spule gibt es jetzt die Aktion "Trocknen protokollieren" (Temperatur, Dauer, optionale Notiz, z.B. für PETG, Nylon oder TPU). Der Eintrag erscheint zusammen mit den anderen Ereignissen im Verlauf der Spule.

## [0.20.1] - 2026-09-27

### Behoben
- Der Verlauf einer Spule zeigte bisher nichts an, wenn sie aus der Bambu-Cloud importiert oder durch den Cloud-Abgleich geändert wurde (nur ein Sammel-Eintrag am Lager wurde geschrieben). Jetzt bekommt jede Spule dafür einen eigenen Eintrag: Anlegen, Restgewicht-Änderung sowie Archivieren/Wiederherstellen durch den Abgleich. Ein Abgleich ohne echte Änderung erzeugt weiterhin keinen Eintrag.
- Die Einträge im Verlauf einer Spule zeigten nur Beschreibung, Datum und Person - nicht, was sich geändert hat. Jetzt steht dabei, ob angelegt/geändert/ein Ereignis war, und bei Änderungen direkt "vorher → nachher" (z.B. Restgewicht).

### Geändert
- Beim Bambu-Cloud-Import ist "Verbindung für dieses Lager merken" jetzt standardmäßig angehakt (Besitzer können den Haken weiterhin entfernen).

## [0.20.0] - 2026-09-27

### Behoben
- Der CSV-/Excel-Export öffnete sich beim Anklicken als leere Seite statt als Download. Grund: Die App merkt sich Seiten zum Offline-Nutzen (PWA) und hat den Export-Link fälschlich dafür gehalten. Der Download läuft jetzt anders (im Hintergrund geladen, dann gespeichert) und lässt sich davon nicht mehr stören.

### Hinzugefuegt
- Echter Excel-Export (.xlsx) zusätzlich zu CSV und JSON – Zahlen und Daten bleiben in Excel Zahl und Datum, nicht nur Text.
- Beim Hinzufügen zur Wunschliste lassen sich Hersteller und Material jetzt wie beim Anlegen einer Spule aus einer Liste auswählen, statt nur Freitext einzutippen.
- Neue Aktion "Zur Wunschliste" bei jeder Spule: legt mit einem Klick einen Wunsch mit Hersteller, Material und Farbe der Spule an – praktisch zum Nachbestellen.

### Hinweis zum Update
- Neue Abhängigkeit `exceljs` für den Excel-Export (kein Bordmittel kann eine echte .xlsx-Datei ohne Fremdbibliothek erzeugen); wird beim Update automatisch mitinstalliert.

## [0.19.0] - 2026-09-27

### Hinzugefuegt
- Wunschliste (neuer Menüpunkt): eine Liste für die ganze Installation, gedacht für eine Sammelbestellung. Jeder sieht, wer was hinzugefügt hat und wann. Titel, Notiz und Menge ändern oder löschen darf nur, wer den Eintrag angelegt hat, oder ein Admin – den Status (offen/bestellt/erledigt) darf aber jeder setzen, damit alle mitwirken können.
- Zusatzfelder: Unter Einstellungen → Filamente lassen sich frei eigene Felder anlegen (z.B. "Charge", "Bewertung", Text/Zahl/Datum/Ja-Nein). Sie erscheinen dann im Formular jeder Spule.
- Zweifarbiges Filament: Beim Anlegen einer Spule lässt sich eine zweite Farbe angeben, die Farbanzeige zeigt dann beide Farben.
- Filament-Durchmesser: Materialien können auf 2,85mm gestellt werden (Standard weiter 1,75mm); die Restlängen-Anzeige rechnet damit.
- Notiz pro Spule (z.B. Eindruck beim Drucken) und ein "Verlauf"-Knopf, der das Änderungsprotokoll genau dieser Spule zeigt.
- Export des Filament-Bestands als CSV oder JSON-Datei (Links auf der Spulen-Seite), inklusive Restlänge.

### Behoben
- Der CSV-Export öffnete sich in Excel mit deutscher Spracheinstellung als eine einzige Spalte statt in Spalten aufgeteilt. Er trennt jetzt mit Semikolon statt Komma, wie es deutsches Excel per Doppelklick erwartet.

## [0.18.0] - 2026-09-27

### Hinzugefuegt
- Materialien haben jetzt eine Dichte (g/cm³) - für die mitgelieferten Materialien bereits mit typischen Werten befüllt (z.B. PLA 1,24, PETG 1,27, ABS 1,04). Unter Einstellungen → Stammdaten lässt sie sich pro Material eintragen oder anpassen.
- Die Listenansicht der Spulen zeigt jetzt eine ungefähre Restlänge in Metern (aus Restgewicht und Dichte, Standard-Durchmesser 1,75mm) - eine Näherung, keine Messung. Ohne bekannte Dichte des Materials erscheint ein Strich.

### Behoben
- Der Änderungsverlauf in der App ("i"-Knopf) zeigte die Versionen 0.15.0 bis 0.17.0 nicht oder nur unvollständig, weil die Überschrift "Hinzugefügt" (mit Umlaut) in diesem Dokument nicht zur erwarteten Schreibweise passte. Alle drei Versionen sind jetzt vollständig sichtbar; die genannten Funktionen selbst waren davon nicht betroffen.

## [0.17.0] - 2026-09-27

### Hinzugefuegt
- Automatischer Verbrauch pro Druck: In den Drucker-Einstellungen ordnest du jedem AMS-Slot (und der extern eingelegten Spule) eine Spule aus FilaPilot zu. Beginnt und endet ein Druck, bucht FilaPilot automatisch den Verbrauch anhand des AMS-Füllstands, legt einen Druckauftrag mit Gewicht und Kosten an und aktualisiert das Restgewicht. Fehlgeschlagene Drucke werden als solche markiert, der Verbrauch aber trotzdem gebucht.
- Statistik-Seite zeigt "Letzte Druckaufträge" mit Drucker, Spule, Gewicht, Kosten und Datum.
- Bekannte Einschränkung: Die AMS-Feldnamen im Drucker-Status stammen aus öffentlich bekannter Dokumentation, nicht von einem echten Drucker verifiziert; der AMS-Füllstand in Prozent bezieht sich auf das Gewicht, das der Drucker kennt (nicht zwingend das in FilaPilot hinterlegte Ursprungsgewicht) - die Gramm-Angabe ist eine Näherung; ein Serverneustart während eines laufenden Drucks verliert die Erkennung für diesen einen Auftrag.

## [0.16.0] - 2026-09-27

### Hinzugefuegt
- Vier Ansichten der Spulenliste: Standard, Kompakt (kleine Kacheln, Aktionen im Menü), Liste (Tabelle mit allen Angaben: Farbe mit Farbcode, Hersteller, Material, Düsen- und Betttemperatur, Restgewicht, Lagerort, Preis, Kaufdatum, Hinzugefügt-Datum, Status) und Farbkacheln. Die zuletzt gewählte Ansicht wird pro Konto gespeichert und beim nächsten Öffnen (auch auf einem anderen Gerät) wieder angezeigt. Auf schmalen Handys startet neuen Konten die Kompakt-Ansicht.
- Die Zahl der Spulen pro Seite ist einstellbar (12, 24, 48, 96 oder alle) und wird ebenfalls im Konto gemerkt; darunter gibt es Zurück/Weiter.
- Auf der Spulen-Seite steht bei verbundenen Lagern, wann zuletzt aus der Bambu-Cloud aktualisiert wurde (Datum, Uhrzeit, automatisch oder von Hand), ob die automatische Aktualisierung an ist und, falls der letzte Versuch fehlschlug, warum.
- Automatischer Abgleich mit der Bambu-Cloud für alle Lager mit gemerkter Verbindung. Das Intervall stellt der Admin unter Einstellungen → Allgemein ein (aus, oder alle 1, 3, 6, 12 oder 24 Stunden). Ein Fehler wird vermerkt und nicht sofort wiederholt; ein abgelaufenes Token trennt die Verbindung wie beim manuellen Abgleich.

## [0.15.0] - 2026-09-26

### Hinzugefuegt
- Spulen durchsuchen und filtern: Suchfeld (Hersteller, Material, Farbe, Lagerort) sowie Filter nach Hersteller, Material, Farbe, Lagerort, Restgewicht (von/bis), Kaufpreis (von/bis) und "Nur fast leere". Die Liste lässt sich nach Material und Farbe, Hersteller, Restgewicht, Kaufpreis oder zuletzt hinzugefügt sortieren.
- Anzahlen: Über der Liste steht, wie viele Spulen erfasst sind ("5 von 12 Spulen", bei Bedarf mit Anzahl der archivierten) und das gesamte Restgewicht der angezeigten Spulen.
- Einstellungen → Lager → "Spulen verschieben": alle Spulen eines Lagers (auch archivierte) samt Verbrauchsverlauf in ein anderes Lager verschieben. Dafür braucht man Besitzer-Rechte im Quell-Lager und Bearbeiten-Rechte im Ziel-Lager.

### Behoben
- Wird eine einzelne Spule in ein anderes Lager verschoben, zieht ihr Verbrauchsverlauf jetzt mit um, sodass die Statistik beider Lager stimmt.

## [0.14.6] - 2026-09-26

### Behoben
- Bambu-Import: Ist "Restgewicht bereits importierter Spulen aktualisieren" angehakt, werden alle bereits importierten Spulen aktualisiert, auch wenn keine neue Spule ausgewählt ist. Vorher blieb der Button bei "0 importieren" gesperrt.

## [0.14.5] - 2026-09-26

### Hinzugefuegt
- Statistik nach Zeit: Auf der Statistik-Seite zeigt ein Diagramm den Verbrauch pro Tag, Woche, Monat oder Jahr (umschaltbar), dazu den Verbrauch
  im Zeitraum, die Kosten (aus dem Kaufpreis der Spulen) und die Aufteilung nach Material-Typ und Hersteller. Es gilt für das gewählte Lager
  oder für "Alle Lager". Archivierte Spulen zählen mit.
- Der Verbrauch wird seit dem Update auf 0.14.3 mit Datum erfasst. Früherer Verbrauch hat kein Datum und steht weiter nur in den Gesamtwerten.
  Als Tag zählt der Tag, an dem das Gewicht geändert oder mit der Cloud abgeglichen wurde, nicht der Tag des Drucks.

## [0.14.4] - 2026-09-26

### Hinzugefuegt
- Bambu-Verbindung pro Lager: Beim Anmelden im Import-Dialog kann ein Besitzer "Verbindung für dieses Lager merken" wählen. FilaPilot speichert
  dann nur den Zugang (verschlüsselt, nie dein Passwort). Jedes Lager hat seine eigene Verbindung, du kannst also in einem Lager ein anderes
  Bambu-Konto nutzen als im anderen. Ohne Passwort und ohne Code, bis der Zugang abläuft (etwa 90 Tage), danach meldest du dich einmal neu an.
- Neuer Knopf "Aus Cloud aktualisieren" auf der Spulen-Seite (bei verbundenem Lager), ohne Auswahl: Bestehende Spulen bekommen das aktuelle
  Restgewicht aus der Cloud, neue Spulen werden angelegt, und Spulen, die in der Cloud entfernt wurden, werden als erledigt archiviert.
  Taucht eine Spule wieder auf, wird sie wiederhergestellt. Von Hand archivierte Spulen bleiben unberührt.
- Schutz vor Fehlern: Ist die Liste aus der Cloud leer, unvollständig oder fehlen ungewöhnlich viele Spulen, wird nichts archiviert, und FilaPilot
  weist darauf hin. Bei Spulen aus der Cloud gewinnt die Cloud: Ein von Hand geändertes Restgewicht wird beim nächsten Abgleich überschrieben.
- Der Import mit Auswahl funktioniert bei verbundenem Lager ebenfalls ohne erneutes Anmelden ("Spulen auswählen …").

### Hinweis zum Update
- Neue Datenbank-Tabelle; das Update-Skript gleicht sie automatisch ab. Das gemerkte Zugangs-Token wird mit einem Schlüssel aus `SESSION_SECRET`
  verschlüsselt. Nach einem Umzug mit anderem `SESSION_SECRET` gilt das Lager als nicht verbunden, und du meldest dich einmal neu an.

## [0.14.3] - 2026-09-26

### Hinzugefuegt
- Spulen archivieren: Statt eine leere Spule zu löschen, kannst du sie archivieren. Sie verschwindet aus dem Bestand (und aus "Fast leer"),
  ihr Verbrauch bleibt aber in der Statistik. Mit "Archiv anzeigen" siehst du archivierte Spulen, mit "Wiederherstellen" holst du sie zurück.
- FilaPilot hält jetzt jede Änderung des Restgewichts mit Datum fest. Das ist die Grundlage für die geplante Statistik nach Tag, Woche, Monat
  und Jahr. Es zählt ab diesem Update, frühere Verbräuche haben kein Datum.

### Geändert
- Beim Löschen einer Spule weist FilaPilot darauf hin, dass ihr Verbrauch dann aus der Statistik verschwindet, und empfiehlt das Archivieren.

### Hinweis zum Update
- Neue Datenbank-Spalten und -Tabelle; das Update-Skript gleicht sie automatisch ab. Deine Spulen bleiben unverändert.

## [0.14.2] - 2026-09-26

### Behoben
- Import aus der Bambu-Cloud: Nach der Anmeldung mit Passwort erschien die Eingabe des Bestätigungscodes nicht, sondern eine Fehlermeldung,
  obwohl Bambu den Code per E-Mail geschickt hatte. Der Code-Schritt funktioniert jetzt, und es werden keine überflüssigen
  E-Mails mehr ausgelöst: Ein neuer Code wird nur noch auf Wunsch angefordert ("Code senden", höchstens einmal pro Minute).
- Fehlermeldungen beim Import nennen jetzt den Schritt und den HTTP-Status (zum Beispiel "Schritt: Spulenliste, HTTP 400"), damit sich
  Probleme besser eingrenzen lassen.

## [0.14.1] - 2026-09-26

### Behoben
- Nach dem Update auf 0.14.0 konnte die Spulen-Seite mit "Es ist ein unerwarteter Fehler aufgetreten" stehen bleiben, weil der
  Datenbank-Abgleich beim Update nicht durchlief. Mit dieser Version läuft das Update wieder ohne Handarbeit durch.

### Hinweis zum Update
- Wenn du 0.14.0 schon installiert hast: Führe das Update einfach noch einmal aus (Aufgabenplaner → "FilaPilot aktualisieren").
  Der Datenbank-Abgleich holt dabei die fehlende Spalte nach, deine Daten bleiben unverändert.

## [0.14.0] - 2026-09-26

### Hinzugefuegt
- Import aus der Bambu-Cloud: Auf der Spulen-Seite eines Lagers gibt es den Knopf "Aus Bambu-Cloud importieren". Du meldest dich mit
  deinem Bambu-Konto an (bei Bedarf mit dem Code, den Bambu dir per E-Mail schickt), siehst eine Vorschau deiner Spulen aus Bambu
  Studio und wählst, welche du in dieses Lager übernehmen möchtest. Marke, Material, Farbe und Restgewicht werden übernommen.
  Fehlende Hersteller und Materialien legt FilaPilot dabei selbst an.
- Bereits importierte Spulen werden erkannt und nicht doppelt angelegt. Bei einem erneuten Import kannst du das Restgewicht der schon
  importierten Spulen aktualisieren.
- Wenn die automatische Anmeldung nicht klappt, kannst du stattdessen eine gespeicherte Filamentliste (JSON-Datei) verwenden.

### Hinweis zum Update
- Neue Datenbank-Spalte (Bambu-Nummer der Spule); das Update-Skript gleicht sie automatisch ab. Der Import nutzt die inoffizielle
  Schnittstelle von Bambu und ist nicht mit einem echten Konto getestet worden. Passwort und Zugang werden nicht gespeichert und nach
  dem Import verworfen. Die Anmeldung per Authenticator-App wird noch nicht unterstützt.

## [0.13.0] - 2026-09-26

### Hinzugefuegt
- Mehrere Lager: Du kannst mehrere getrennte Filament-Bestände führen, zum Beispiel "Werkstatt" oder "Büro". Jedes Lager
  hat eigene Spulen, eigene Drucker, ein eigenes Dashboard und eine eigene Statistik. Zwischen den Lagern wechselst du oben in
  der Seitenleiste (am Handy in der Kopfzeile). "Alle Lager" zeigt eine Übersicht mit den Zahlen aller Lager im Vergleich.
- Jedes Lager hat Mitglieder mit Rollen: Besitzer verwalten das Lager, die Mitglieder und die Drucker, Bearbeiter pflegen die
  Spulen, Betrachter dürfen nur ansehen. Wer nicht Mitglied ist, sieht das Lager gar nicht.
- Jeder kann unter Einstellungen → Lager ein neues Lager anlegen und frei benennen, es umbenennen und eine Farbe wählen.
- Eine Spule lässt sich in ein anderes Lager verschieben (im Dialog "Spule bearbeiten").
- Ein Lager kann samt Spulen und Druckern gelöscht werden. Zur Bestätigung musst du den Namen des Lagers eintippen.
- Das Änderungsprotokoll zeigt zu jedem Eintrag das Lager und lässt sich danach filtern.

### Geändert
- Drucker gehören jetzt fest zu einem Lager. Sie können von den Besitzern des Lagers angelegt und geändert werden, nicht mehr
  nur von Admins. Der Live-Status eines Druckers geht nur noch an die Mitglieder seines Lagers.
- Neu angelegte Benutzer sehen zunächst kein Lager: Ein Besitzer oder Admin muss sie als Mitglied hinzufügen oder sie legen
  selbst ein Lager an.

### Hinweis zum Update
- Neue Datenbank-Tabellen und -Spalten; das Update-Skript gleicht sie automatisch ab. Beim ersten Start entsteht ein Lager
  "Hauptlager" mit allen bisherigen Spulen und Druckern. Alle bisherigen Benutzer werden dort Mitglied (Admins als Besitzer, alle
  anderen als Bearbeiter), sodass sich zunächst nichts ändert. Ältere Sicherungen lassen sich weiter wiederherstellen.

## [0.12.1] - 2026-09-26

### Behoben
- Die Anmeldung funktionierte nicht, wenn FilaPilot im Heimnetz über eine normale `http://`-Adresse aufgerufen
  wurde (z. B. `http://192.168.1.50:8090`), weil der Browser das Anmelde-Cookie dort nicht speicherte. Über
  `https://` (z. B. mit Reverse-Proxy) hat es schon vorher funktioniert und bleibt unverändert.

### Hinweis zum Update
- Neue Skripte `scripts/init-env.sh` (erzeugt die `.env` mit Zufalls-Schlüsseln und freiem Port) und
  `scripts/set-env.sh` (ändert Adresse oder Port). Neu ist außerdem die Installationsanleitung
  `docs/installation/synology.md`. Für bestehende Installationen ändert sich nichts.

## [0.12.0] - 2026-09-26

### Hinzugefuegt
- Oben rechts gibt es jetzt ein "i"-Symbol. Dort siehst du, was sich in welcher Version geändert hat. Gibt es
  etwas Neues, blinkt das Symbol rot, bis du es einmal angeklickt hast.

## [0.11.0] - 2026-09-25

### Hinzugefuegt
- Zu jeder Spule kannst du jetzt ein Foto speichern, zum Beispiel direkt mit dem Handy aufgenommen. Es wird auf
  der Spulenkarte angezeigt. Das geht nur, wenn ein Admin "Foto-Upload für Spulen erlauben" eingeschaltet hat.
- Spulen, die fast leer sind (weniger als 15 % Rest), sind jetzt mit "Fast leer" gekennzeichnet.
- In der Statistik siehst du den Verbrauch zusätzlich nach Material-Art, zum Beispiel alle PLA-Sorten zusammen.
- Admins können eine heruntergeladene Sicherung wieder hochladen, zum Beispiel beim Umzug auf ein neues Gerät.
- Im Änderungsprotokoll stehen jetzt auch An- und Abmeldungen sowie automatische Vorgänge wie die nächtliche
  Sicherung.

### Sicherheit
- Der Live-Status der Drucker ist jetzt nur noch für angemeldete Benutzer sichtbar.

### Hinweis zum Update
- Die Konfiguration des Frontend-Servers (`nginx.conf`) wurde angepasst, damit Fotos und Sicherungen
  hochgeladen werden können. Steht ein eigener Reverse-Proxy davor, muss dort ebenfalls eine größere
  Upload-Grenze erlaubt sein (Fotos bis 6 MB, Sicherungen bis 2 GB).

## [0.10.0] - 2026-09-24

### Hinzugefuegt
- Admins können einstellen, wie lange das Änderungsprotokoll aufbewahrt wird (Einstellungen → System → Allgemein,
  Standard 12 Monate, 0 = für immer). Ältere Einträge werden nachts automatisch gelöscht.

### Hinweis zum Update
- Neue Datenbank-Spalte; das Update-Skript gleicht sie automatisch ab. Bestehende Installationen bekommen den
  Standard von 12 Monaten - ältere Einträge werden nach dem nächsten nächtlichen Lauf entfernt, wenn du den Wert
  nicht erhöhst oder auf 0 setzt.

## [0.9.0] - 2026-09-24

### Hinzugefuegt
- Neues Änderungsprotokoll (Einstellungen → Protokoll, nur für Admins): Wer hat wann was angelegt, geändert
  oder gelöscht? Mit Suche und Filtern nach Zeitraum, Bereich, Aktion und Benutzer. Passwörter und
  Zugangscodes werden nie protokolliert.
- Die Benutzerliste zeigt jetzt auch, wann jemand zuletzt aktiv war.

### Hinweis zum Update
- Neue Datenbank-Tabelle und -Spalte; das Update-Skript gleicht sie automatisch ab. Das Protokoll beginnt beim
  Update, frühere Änderungen sind nicht nachträglich erfasst.

## [0.8.0] - 2026-09-24

### Hinzugefuegt
- Alte Sicherungen werden automatisch gelöscht. Wie viele behalten werden (Standard 14), stellen Admins unter
  Einstellungen → System ein.
- Eine Sicherung lässt sich auf den eigenen Rechner herunterladen.
- Die Benutzerliste zeigt, wann ein Konto erstellt wurde und wann sich der Benutzer zuletzt angemeldet hat.

### Hinweis zum Update
- Zwei neue Datenbank-Spalten; das Update-Skript gleicht sie automatisch ab.

## [0.7.0] - 2026-09-24

### Hinzugefuegt
- Übersicht aller vorhandenen Sicherungen mit Datum, Inhalt und Größe (Einstellungen → System).
- Eine Sicherung kann wiederhergestellt werden (nur Admins, mit Bestätigungswort). Vorher wird der aktuelle
  Stand automatisch gesichert, und bei einem Fehler bleibt alles unverändert. Auch Fotos werden zurückgesetzt.
  So ist der Umzug auf ein neues Gerät möglich.

### Behoben
- Nach einem Umzug führte das gespeicherte E-Mail-Passwort zu Fehlern beim Anlegen von Benutzern. Jetzt gibt es
  keinen Fehler mehr, du gibst das E-Mail-Passwort einfach einmal neu ein.

## [0.6.0] - 2026-09-24

### Hinzugefuegt
- Ansicht für das Smartphone, auch als installierte App: Die Navigation ist unten am Bildschirm, Karten und
  Dialoge passen sich der Größe an, und Abmelden findest du unter Einstellungen → Mein Konto.

## [0.5.0] - 2026-09-23

### Hinzugefuegt
- Einrichtungsbildschirm: Beim ersten Start legst du den ersten Administrator direkt im Browser an, mit
  eigenem Passwort.

## [0.4.0] - 2026-09-23

### Hinzugefuegt
- Admins können Benutzer bearbeiten, löschen und ihr Passwort zurücksetzen. Der letzte Admin und das eigene
  Konto sind dabei geschützt.
- Ein Knopf sendet eine Test-E-Mail und zeigt bei Problemen die genaue Fehlermeldung des Mailservers.

## [0.3.2] - 2026-09-23

### Geändert
- Die Einstellungen sind in Reiter aufgeteilt: Mein Konto, Benutzer, Filamente und System. Normale Benutzer
  sehen nur "Mein Konto".
- Überall heißt es jetzt "Benutzer" statt "Nutzer".

### Behoben
- Der Knopf "Aktualisieren" im Update-Hinweis lädt jetzt zuverlässig die neue Version. Der Hinweis erscheint
  unten rechts und verdeckt die Kopfzeile nicht mehr.

## [0.3.1] - 2026-09-23

### Behoben
- Wenn die Datenbank kurz nicht antwortete, fiel die ganze App aus. Jetzt erscheint stattdessen eine
  Fehlermeldung, und die App läuft weiter.

### Hinweis zum Update
- Hinter dem Reverse-Proxy wird die echte Adresse des Besuchers für die Begrenzung der Anmeldeversuche
  verwendet (Einstellung `TRUST_PROXY_HOPS`, Standard 2).

## [0.3.0] - 2026-09-23

### Hinzugefuegt
- Du wählst zuerst den Hersteller und dann das Material. Zur Auswahl stehen nur passende Materialien. Rund
  70 Materialien mit Richttemperaturen sind schon vorbefüllt.
- Die Temperaturen (Düse und Bett) werden im Spulen-Dialog und auf den Spulenkarten angezeigt.
- Admins können Hersteller und Materialien in den Einstellungen anlegen, ändern und löschen. Löschen geht
  nicht, solange Spulen den Eintrag noch nutzen.
- Bei den E-Mail-Einstellungen wählst du die Verschlüsselung jetzt aus einer Liste (STARTTLS Port 587 oder SSL
  Port 465).

### Behoben
- Wenn der E-Mail-Versand fehlschlägt, wird der Benutzer trotzdem angelegt, und das Startpasswort wird
  angezeigt.

### Hinweis zum Update
- Das Datenbank-Schema ändert sich (ein Material bekommt einen optionalen Hersteller); das Update-Skript
  gleicht es automatisch ab.

## [0.2.3] - 2026-09-23

### Hinzugefuegt
- Steht eine neue Version bereit, erscheint ein Hinweis mit dem Knopf "Aktualisieren". Strg+F5 ist nicht mehr
  nötig. Geprüft wird beim Öffnen, beim Zurückkehren zum Tab und alle 15 Minuten.

## [0.2.2] - 2026-09-23

### Geändert
- Alle Auswahllisten sind jetzt alphabetisch sortiert.
- Beim Anmelden und beim Zurücksetzen des Passworts spielt die Groß- und Kleinschreibung von Benutzername und
  E-Mail-Adresse keine Rolle mehr. Doppelte Benutzer in anderer Schreibweise werden abgelehnt.

## [0.2.1] - 2026-09-23

### Behoben
- Knöpfe und Auswahlfelder zeigen jetzt die Hand als Mauszeiger.

### Hinweis zum Update
- Das Update-Skript setzt `git safe.directory` automatisch und gleicht das Datenbank-Schema bei Updates
  automatisch ab (`prisma db push`).

## [0.2.0] - 2026-09-22

### Hinzugefuegt
- Zu jeder Spule gibt es ein druckbares QR-Label mit Material, Farbe und Hersteller (Aktion "QR-Label" auf der
  Spulen-Seite).
- Neue Statistik-Seite: Spulen gesamt, verbrauchtes Filament, Restbestand und Spulen mit niedrigem Bestand,
  dazu der Verbrauch nach Material und nach Hersteller.

## [0.1.0] - 2026-09-22

### Hinzugefuegt
- Passwort vergessen: Per E-Mail kommt ein Link, der nur kurze Zeit gültig ist.
- Jeder Benutzer kann in Mein Konto seine eigene Akzentfarbe wählen und wieder zurücksetzen.
- Einstellungen für Admins: Foto-Upload, Abfrage-Intervall der Drucker, Sicherung, E-Mail-Server und
  Benutzerverwaltung.
- Jede Nacht wird automatisch eine Sicherung angelegt.
- Drucker-Verwaltung für Bambu Lab: Live-Status, Einrichtungsanleitung zum Aufklappen. Der Zugangscode des
  Druckers wird nie angezeigt.

### Behoben
- Sicherungen schlugen mit einer Fehlermeldung fehl. Jetzt funktionieren sie.
- Das Zurücksetzen des Passworts ließ sich ohne E-Mail-Server nicht abschließen. Jetzt steht der Link dann im
  Protokoll des Servers.
- Nicht erreichbare Drucker blockierten den Verbindungsaufbau lange. Jetzt kommt schnell eine Fehlermeldung.
- Die Spulen-Seite blieb bei einem Ladefehler bei "Lädt…" hängen. Jetzt erscheint eine Fehlermeldung mit dem
  Knopf "Wiederholen".

## [0.0.2] - 2026-09-21

### Hinzugefuegt
- Hersteller wählst du jetzt aus einer Liste bekannter Hersteller statt sie einzutippen. Die Liste lässt sich
  in den Einstellungen pflegen.
- Die Versionsnummer steht oben rechts in der App.
- Die App hat jetzt ein eigenes Symbol (Spule) im Browser und auf dem Startbildschirm.

### Hinweis zum Update
- Behoben: Der Produktions-Docker-Build (fehlendes `.dockerignore`, ungebautes `shared`-Paket). Für generierte
  Secrets `openssl rand -hex` statt `-base64` verwenden (Base64 kann `/` enthalten und die Datenbank-Adresse
  ungültig machen).

## [0.0.1] - 2026-09-20

### Hinzugefuegt
- Erste Version: Anmeldung mit erzwungenem Passwortwechsel beim ersten Login sowie Spulen anlegen, ändern und
  löschen.
