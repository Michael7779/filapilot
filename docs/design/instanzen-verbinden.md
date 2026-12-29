# Entwurf: Mehrere FilaPilot-Installationen verbinden

Stand: **Vorschlag vom 2026-12-29, noch nicht abgestimmt, nichts davon ist gebaut.** Grundlage ist der Code von Version 0.84.1.

## 1. Ziel

Mehrere FilaPilot-Installationen stehen auf verschiedenen DiskStations in verschiedenen Heimnetzen. Dann soll möglich sein:

1. Ein ganzes Lager samt Drucker und Kamerabild einer Person in einer anderen Installation freigeben.
2. Sammelbestellungen über mehrere Installationen: Filament-Wunschliste und SizzleBrothers.
3. Spulen oder ein ganzes Lager von einer Installation in eine andere verschieben.

Alle drei Punkte sind machbar. Die Voraussetzung ist, dass sich die DiskStations gegenseitig erreichen können (Abschnitt 3).

## 2. Was heute schon ohne neuen Code geht: ein Gastkonto

Der Gastgeber legt der anderen Person unter Einstellungen → Benutzer ein Konto an und macht sie unter Einstellungen → Lager →
Mitglieder zum Betrachter oder Bearbeiter. Ist die DiskStation des Gastgebers von außen erreichbar (Installationsanleitung,
Teil F), kann die Person über seine Adresse:

- das Lager mit allen Spulen und Fotos ansehen und als Bearbeiter auch ändern,
- den Drucker, die AMS-Fächer, die letzten Drucke und das Kamerabild sehen (als Bearbeiter auch das Kammerlicht schalten),
- Wünsche in die Wunschliste des Gastgebers eintragen, also an seiner Sammelbestellung teilnehmen,
- mit zusätzlicher Freigabe auch die SizzleBrothers-Liste benutzen.

Grenzen dieses Wegs:

- Es ist eine zweite Adresse mit eigener Anmeldung. Das Lager erscheint nicht im eigenen FilaPilot.
- Die Person sieht die gesamte Wunschliste samt Namen, kann beim Gastgeber eigene Lager anlegen und Hersteller und
  Materialien hinzufügen.
- Spulen lassen sich damit nicht in die eigene Installation verschieben.

Der Weg eignet sich auch als Probe: Klappt der Zugriff von außen, ist die wichtigste Voraussetzung für die Verbindung zwischen
den Installationen erfüllt.

## 3. Voraussetzung: Erreichbarkeit

- Wer etwas **freigibt** (Lager, Drucker, Sammelbestellung), muss von der anderen DiskStation aus erreichbar sein. Wer nur
  **mitnutzt**, braucht nichts zu öffnen, denn seine Installation baut die Verbindung selbst nach außen auf.
- Normalfall: die HTTPS-Adresse aus Teil F der Installationsanleitung (DDNS, Zertifikat, Reverse-Proxy, Portfreigabe).
- Manche Internetanschlüsse haben keine eigene öffentliche IPv4-Adresse (DS-Lite, CGNAT, häufig bei Kabelanschlüssen). Dann
  funktioniert die Portfreigabe nicht. Ausweg ist ein privates Netz zwischen den DiskStations, zum Beispiel Tailscale oder
  WireGuard. Ob ein Docker-Container auf der Synology darüber nach außen kommt, muss vorher an den echten Geräten geprüft werden.
- Synology QuickConnect reicht nicht, es leitet nur Synologys eigene Dienste weiter.
- Die Kamera funktioniert wie heute nur, wenn die DiskStation des Gastgebers im selben Netz wie der Drucker steht.
- Achtung beim Umstellen auf HTTPS: Die Anmeldung über die alte `http://IP:Port`-Adresse klappt danach nicht mehr.

## 4. Grundprinzip

**Die Daten bleiben beim Besitzer.** Es wird nichts doppelt geführt und nichts hin und her kopiert. Die mitnutzende Installation
zeigt die Daten des Gastgebers live an und reicht Änderungen an ihn weiter.

```
Browser ──> eigenes FilaPilot ──(HTTPS, Verbindungsschlüssel)──> FilaPilot des Gastgebers ──> Drucker, Kamera
            reicht nur weiter                                     prüft Rechte, speichert
```

- Vorteil: keine Konflikte, ein Widerruf wirkt sofort, Zugangscodes und das Bambu-Konto verlassen den Gastgeber nie.
- Nachteil: Ist der Gastgeber nicht erreichbar, sieht der Mitnutzer das Lager und die Sammelbestellung nicht.

**Gastkonto im Hintergrund.** Beim Gastgeber bekommt jede freigeschaltete Person ein Gastkonto ohne Anmeldemöglichkeit, zum
Beispiel „Anna (Werkstatt Nord)“. Damit gelten dieselben Lager-Rollen, dieselben Prüfungen, dasselbe Änderungsprotokoll und
dieselben Routen wie für lokale Benutzer. Hat die Person beim Gastgeber schon ein Konto, wird dieses verknüpft, damit sie in
der Abrechnung nicht zweimal auftaucht.

## 5. Verbindung herstellen und freigeben

1. Ein Admin des Gastgebers erzeugt unter Einstellungen → Verbindungen einen Einladungscode (einmal verwendbar, 24 Stunden gültig).
2. Ein Admin der anderen Installation fügt ihn dort ein. Beide Seiten tauschen Namen, Version und einen dauerhaften Schlüssel aus.
3. Der Admin der anderen Installation wählt, welche seiner Benutzer die Verbindung nutzen dürfen.
4. Der Gastgeber legt je Person fest:

| Freigabe | Möglichkeiten |
|---|---|
| Lager (auch mehrere) | nur ansehen oder bearbeiten, nie Besitzer |
| Drucker dieses Lagers | ja oder nein |
| Kamerabild | ja oder nein, Standard **nein** |
| Kammerlicht | ja oder nein, Standard nein |
| Sammelbestellung Filament | ja oder nein |
| Sammelbestellung SizzleBrothers | ja oder nein |

Jede Freigabe und jede ganze Verbindung lässt sich jederzeit beenden.

**Wichtig zum Vertrauen:** Der Gastgeber glaubt der anderen Installation, welche Person gerade handelt. Deren Admin kann also
alles sehen und tun, was irgendeiner ihrer Personen freigegeben ist. Das lässt sich technisch nicht verhindern.

## 6. Geteiltes Lager und Drucker

Das fremde Lager erscheint im Lager-Umschalter als „Werkstatt (bei Werkstatt Nord)“.

| Funktion | Mitnutzer | Bemerkung |
|---|---|---|
| Spulenliste, Ansichten, Suche, Filter, Fotos | ja | |
| Spule anlegen, ändern, löschen, archivieren, wiegen, trocknen, Verlauf | nur „bearbeiten“ | mit Stammdaten und Zusatzfeldern des Gastgebers |
| Mehrere Spulen anlegen oder ändern | nur „bearbeiten“ | |
| Foto hochladen | nur „bearbeiten“ | sofern beim Gastgeber eingeschaltet |
| Etiketten, Inventurliste, Export | ja | entsteht im Browser bzw. beim Gastgeber |
| Dashboard und Statistik des Lagers | ja | „Alle Lager“ zählt fremde Lager zunächst **nicht** mit |
| Filament-Vergleich und Beratung | ja | mit dem Bestand und den Materialeigenschaften des Gastgebers |
| „Zur Wunschliste“ an einer fremden Spule | ja | legt den Wunsch in der eigenen Liste an, Zuordnung über Namen |
| Drucker-Status, AMS, laufender Druck, letzte Drucke | ja, wenn freigegeben | |
| AMS-Fach belegen und leeren | nur „bearbeiten“ | nur mit Spulen des freigegebenen Lagers |
| Kamerabild, Kammerlicht | einzeln freizugeben | |
| Drucker anlegen, verbinden, teilen, verschieben, löschen, Kamera einrichten | nein | bleibt beim Gastgeber |
| Bambu-Anmeldung, Cloud-Abgleich, Spoolman-Import, Aufräumen | nein | |
| Lager umbenennen, Mitglieder, Lager-Protokoll, Lager löschen | nein | |
| Hersteller und Materialien neu anlegen | zunächst nein | der Gastgeber pflegt seine Stammdaten selbst |

Sonderfall: Teilt der Gastgeber den Drucker intern mit weiteren Lagern, sieht ein Mitnutzer in deren Fächern nur „belegt“.
Heute sehen beteiligte Lager Material, Farbe und Lagername. Für fremde Installationen soll das nicht gelten.

Nicht in diesem Vorschlag: **eigene Spulen des Mitnutzers im Drucker des Gastgebers** mit Verbrauchsbuchung in der eigenen
Installation. Das wäre eine eigene, deutlich größere Stufe (siehe Abschnitt 14).

### Kamerabild

Die eigene Installation holt die Bilder beim Gastgeber und gibt sie an ihre Browser weiter, je Drucker nur einmal, egal wie
viele zuschauen. Vorgesehen ist ein Bild etwa alle 3 Sekunden. Es belastet den Upload des Gastgebers, geschätzt einige hundert
Kilobit pro Sekunde, und nur solange jemand hinsieht. Das Kamerabild zeigt das Zuhause des Gastgebers, deshalb ist es
standardmäßig aus.

### Technik im Frontend

Die Oberfläche ruft heute an 158 Stellen die Schnittstelle auf, fast alle über eine zentrale Funktion. Ist ein fremdes Lager
gewählt, setzt diese Funktion den Pfad der Verbindung davor. Die Seiten selbst bleiben weitgehend unverändert. Extra anpassen
muss man Kamerabild, Datei-Downloads, Foto-Adressen und zwischengespeicherte Stammdaten beim Wechsel des Lagers. Live-Meldungen
ersetzt in der ersten Fassung ein Nachfragen alle paar Sekunden, solange die Seite offen ist.

## 7. Sammelbestellung Filament

**Vorschlag: Eine Installation ist Gastgeber der Sammelbestellung.** Alle anderen sehen dieselbe Liste live und tragen dort ein.
Ein Abgleich zweier getrennter Listen wird nicht vorgeschlagen: Status, Preise, Versandkosten, „bestellt“ und „im Bestand
angelegt“ würden auseinanderlaufen, und es könnte doppelt bestellt werden.

- Auf der Wunschliste gibt es einen Umschalter „Meine Liste“ oder „Sammelbestellung bei Werkstatt Nord“.
- „In die Sammelbestellung übernehmen“ schickt ausgewählte eigene Wünsche dorthin. Hersteller und Material werden über den
  Namen zugeordnet, denn die internen Kennungen sind je Installation verschieden. Was sich nicht zuordnen lässt, wird gezeigt
  und muss gewählt werden.
- Jede Person steht mit ihrer Installation in der Liste. Ohne das würden zwei gleichnamige Personen in der Abrechnung
  zusammengezählt, weil diese nach dem Namen gruppiert.

Rechte eines Mitnutzers, serverseitig erzwungen:

| Darf | Darf nicht (außer der Gastgeber erlaubt „mitverwalten“) |
|---|---|
| Liste, Bestellliste und Abrechnung sehen | Status, Auswahl und Preis fremder Wünsche ändern |
| eigene Wünsche anlegen, ändern, löschen | Versand und Rabatt ändern |
| eigene Wünsche in die Bestellliste setzen, Lieferform wählen | erledigte entfernen, Liste leeren, Bestellung abschließen |
| Lieferbarkeit im Bambu-Shop ansehen | Bestellbestätigung hochladen |

**Nach der Lieferung** drückt der Mitnutzer „Meine Artikel in mein Lager übernehmen“. Die Spulen entstehen in seiner
Installation, und beim Gastgeber wird der Wunsch als übernommen markiert, damit er nicht zweimal angelegt wird. Dafür nötig:

- Das Anlegen „in den Bestand“ beim Gastgeber übernimmt Gast-Wünsche nicht von selbst.
- „Bestellung erledigt“ und „Wunschliste leeren“ warnen, wenn Gäste ihre Artikel noch nicht übernommen haben, und behalten
  sie, solange der Gastgeber nichts anderes wählt.
- Die E-Mail „wieder lieferbar“ bekommen Gäste in der ersten Fassung nicht, der Gastgeber kennt ihre Adresse nicht.

Offen bleibt, wie heute auch: Es gibt je Installation genau eine laufende Sammelbestellung.

## 8. Sammelbestellung SizzleBrothers

Gleiches Prinzip wie beim Filament, aber einfacher: Die Produkte haben eine weltweit gleiche Nummer aus dem Shop, eine
Zuordnung über Namen ist nicht nötig. Die Freigabe erfolgt getrennt je Person. Mitnutzer dürfen eigene Wünsche anlegen, ändern
und löschen und die Abrechnung sehen. Preise, Versand, Rabatt, Status und Abschließen bleiben beim Gastgeber. Zu ändern ist
eine Stelle: Heute wird ein zweiter Wunsch derselben Person für dasselbe Produkt zusammengefasst, das muss auch für Gäste je
Person geschehen.

## 9. Spulen und Lager verschieben

Verschieben heißt: Danach gibt es die Spule **nur noch in der Ziel-Installation**.

### Ablauf

1. Der Absender wählt einzelne Spulen oder ein ganzes Lager und das Ziel. Die Spulen werden gesperrt (keine Änderung, kein AMS).
2. Der Empfänger sieht eine Vorschau: Spulen, Ziel-Lager (vorhanden oder neu), fehlende Hersteller, Materialien und
   Zusatzfelder. Er bestätigt oder lehnt ab. Ohne Bestätigung kommt nichts an.
3. Der Empfänger legt alles in einem Schritt an. Erst nach seiner Rückmeldung markiert der Absender die Spulen als abgegeben.
4. Bricht die Verbindung ab, kann der Vorgang wiederholt werden, ohne dass etwas doppelt entsteht oder verschwindet. Bis zur
   Bestätigung lässt er sich abbrechen.

Zwei Wege, gleicher Inhalt:

- **Per Datei:** herunterladen, weitergeben, in der anderen Installation hochladen. Braucht keine Netzverbindung zwischen den
  DiskStations. Die Datei ließe sich in zwei verschiedene Installationen einspielen, die Sperre gilt nur je Empfänger.
- **Über die Verbindung:** direkt, mit Bestätigung auf beiden Seiten.

### Was mitgeht

| Angabe | Geht mit | Bemerkung |
|---|---|---|
| Hersteller, Material, Farben, Gewichte, Leergewicht, Lieferform | ja | Fehlendes wird mit Temperaturen, Dichte und Preisen angelegt |
| Notiz, Lagerort, Kaufpreis, Kaufdatum, geöffnet, archiviert | ja | |
| Zusatzfelder | ja | Zuordnung über Name und Art, sonst neu anlegen oder an die Notiz hängen |
| Foto | ja | nicht, wenn beim Empfänger Fotos ausgeschaltet sind |
| QR-Etikett | bleibt gültig | die Spule behält ihre Kennung |
| Verbrauchsverlauf, Druckaufträge | wählbar, Standard nein | siehe unten |
| Lagername, Farbe, Standard-Lagerort, Schalter für Leergewicht | bei ganzem Lager | |
| Drucker | wählbar bei ganzem Lager | Access-Code wird aus Sicherheitsgründen neu eingegeben |
| Bambu-Anmeldung, Mitglieder, Änderungsprotokoll | nein | beim Empfänger neu anmelden bzw. vergeben |
| Wunschliste | nein | gehört zur Installation, nicht zum Lager |

### Verlauf

Standard: **Der bisherige Verbrauch bleibt beim Absender**, die Ziel-Installation zählt ab der Übergabe. Dazu bleibt beim
Absender ein Eintrag „abgegeben“, der nicht im Bestand zählt, aber Statistik und Drucke erhält. Ein Löschen würde beides
mit entfernen.

Zieht jemand mit seinem ganzen Lager auf eine eigene DiskStation um, kann er „Verlauf mitnehmen“ wählen. Dafür muss ein
Druckauftrag auch ohne Drucker bestehen können (Druckername wird mitgespeichert), falls der Drucker nicht mit umzieht.

Ein abgegebener Drucker wird beim Absender ausgeblendet und getrennt, aber nicht gelöscht, weil mit ihm seine Druckaufträge
verschwänden.

### Stolperfallen mit der Bambu-Cloud (im Code nachgeprüft)

- **Beim Absender:** Der Abgleich holt heute jede archivierte Spule zurück, die noch in der Cloud steht und nicht von Hand
  archiviert wurde. Ohne Anpassung käme eine abgegebene Spule beim nächsten Abgleich wieder in den Bestand. „Abgegeben“ muss vom Abgleich, vom
  Wiederherstellen (einzeln und gesammelt), von der Rückfrage „Welche Spule ist das?“ und vom Aufräumen ausgenommen sein.
- **Beim Empfänger:** Behielte die Spule die Cloud-Kennung des alten Bambu-Kontos und ist dort ein anderes Konto verbunden,
  würde der erste Abgleich sie als „in der Cloud entfernt“ archivieren. Die Kennung wird deshalb entfernt. Legt der Empfänger die Rolle ein, greift die vorhandene
  Rückfrage „Welche Spule ist das?“ und verknüpft sie neu.
- Nutzen beide dasselbe Bambu-Konto, muss die Kennung bleiben. Das wird beim Übergeben gefragt.
- Kommt eine Spule später zurück, wird ihr alter Eintrag wiederbelebt statt ein zweiter angelegt.

## 10. Sicherheit

**Wer könnte das missbrauchen?** Fremde aus dem Internet (erratene oder abgegriffene Schlüssel), eine verbundene Installation,
die mehr will als freigegeben ist, und eine übernommene Installation, die schädliche Daten liefert.

**Was der Server erzwingt:**

- Eigener Zugang `/api/peer/v1`, nur mit Verbindungsschlüssel, nie mit Sitzungs-Cookie. **Alles ist verboten, was nicht
  ausdrücklich auf der Erlaubnisliste steht.** Das ist nötig, weil heute jedes angemeldete Konto zum Beispiel Lager oder
  Hersteller anlegen und die ganze Wunschliste lesen darf.
- Gastkonten können sich nicht anmelden, kein Passwort zurücksetzen, nie Admin oder Lager-Besitzer werden.
- Schlüssel: beim Gastgeber nur als Prüfsumme, bei der anderen Seite verschlüsselt. Widerruf wirkt beim nächsten Aufruf.
- Antworten an Gäste enthalten keine Drucker-IP, keine Seriennummer, keine Kamera-Adresse, keine Benutzerlisten.
- Nur HTTPS (Ausnahme nur für ausdrücklich eingetragene Adressen im privaten Netz), keine Weiterleitungen, Zeit- und
  Größengrenzen. Verbindungen anlegen dürfen nur Admins, damit niemand den Server zu beliebigen Adressen schicken kann.
- Alles, was von der Gegenseite kommt, wird mit Zod geprüft. Bilder werden am Dateiinhalt erkannt.
- Eigene Begrenzung der Anfragen je Verbindung. Die heutige Grenze von 300 Anfragen pro Minute je Absender-Adresse würde sonst
  alle Personen einer Installation gemeinsam treffen.
- Jede Änderung durch Gäste steht im Änderungsprotokoll mit Name und Installation.

**Negativ-Tests (je Stufe Pflicht):** ohne oder mit widerrufenem Schlüssel 401; nicht freigegebenes Lager 404; Betrachter
schreibt 403; nicht gelistete Route 404; Kamera ohne Freigabe 403; Anmeldung mit Gastkonto abgelehnt; fremden Wunsch oder
Preis ändern 403; Übergabe ohne Bestätigung legt nichts an; dieselbe Übergabe zweimal erzeugt keine Doppelten.

## 11. Datenmodell

Alle Änderungen sind ergänzend, damit `prisma db push` beim Update ohne Freigabe durchläuft. Mit
`scripts/check-schema-upgrade.sh` wird das vor jedem Release geprüft.

| Neu | Gehört zu | Zweck |
|---|---|---|
| Tabelle Verbindung | Settings | Gegenstelle: Name, Adresse, Richtung, Schlüssel, zuletzt gesehen |
| Tabelle Gast-Zuordnung | User, Verbindung | welche fremde Person welches Konto ist, mit ihren Schaltern |
| Tabelle Übergabe | Spool, Inventory | Zustand eines Verschiebens, verhindert doppeltes Einspielen |
| `User.isGuest` | | Konto ohne Anmeldung |
| Archivgrund „abgegeben“ | Spool | |
| `Spool.transferId`, `Printer.transferredAt` | | Sperre während der Übergabe, abgegebene Drucker |
| `PrintJob.printerId` optional, `printerName` | | nur für „Verlauf mitnehmen“ |

Die Lager-Rollen selbst laufen über die vorhandene Tabelle der Mitgliedschaften.

## 12. Was sonst noch dazugehört

- **Verschiedene Versionen:** Die Installationen aktualisieren sich unabhängig. Die Schnittstelle bekommt eine eigene
  Versionsnummer, wird nur ergänzt und meldet verständlich „bitte zuerst aktualisieren“.
- **Sicherung und Wiederherstellung:** Eine alte Sicherung könnte beendete Freigaben wieder aufleben lassen oder eine
  abgegebene Spule zurückbringen. Nach einer Wiederherstellung bleiben deshalb alle Verbindungen aus, bis ein Admin sie
  bestätigt, und Übergaben werden mit der Gegenseite abgeglichen.
- **Umzug auf eine neue DiskStation:** Verbindungsschlüssel sind wie das E-Mail-Passwort an die alte Installation gebunden,
  Verbindungen werden neu eingerichtet. Ändert sich die Adresse, muss sie bei den Mitnutzern geändert werden.
- **Löschen:** Wird beim Gastgeber ein Lager, ein Gastkonto oder eine Verbindung gelöscht, sieht der Mitnutzer „nicht mehr
  freigegeben“. Wird beim Mitnutzer ein Benutzer gelöscht, wird das dem Gastgeber gemeldet.
- **Installationsanleitung:** Der Satz „deine Daten verlassen dein Zuhause nicht“ muss um die Freigaben ergänzt werden.
- **Oberfläche:** Deutsch und Englisch, Desktop und Handy.
- **Prüfen:** Tests mit zwei Installationen gegeneinander, am Ende ein echter Test mit zwei DiskStations.
- **Anforderungen:** neue Datei `docs/requirements/verbindungen.md`.

## 13. Reihenfolge

Jede Stufe ist ein eigenes Release und für sich benutzbar.

| Stufe | Inhalt | Umfang |
|---|---|---|
| 0 | Gastkonto und Zugriff von außen ausprobieren (Abschnitt 2) | ohne Code |
| 1 | Verbindung herstellen, Lager und Drucker **ansehen**, Kamerabild | groß |
| 2 | Fremdes Lager bearbeiten, wiegen, AMS, Kammerlicht | mittel |
| 3 | Sammelbestellung Filament und SizzleBrothers, Übernahme ins eigene Lager | groß |
| 4 | Spulen und Lager verschieben, per Datei und über die Verbindung | mittel bis groß |

Stufe 4 hängt für den Weg per Datei von keiner anderen ab und kann vorgezogen werden.

## 14. Entscheidungen vor dem Bau

1. **Sammelbestellung:** ein Gastgeber mit gemeinsamer Liste (Empfehlung) oder weiterhin getrennte Listen mit Abgleich?
2. **Erreichbarkeit:** Haben die beteiligten Anschlüsse eine öffentliche IPv4-Adresse? Wenn nicht, muss vor Stufe 1 der Weg
   über ein privates Netz geprüft werden.
3. **Eigene Spulen im fremden Drucker** mit Verbrauch in der eigenen Installation: gebraucht? Empfehlung: erst einmal nicht.
4. **Kaufpreise** im geteilten Lager sichtbar? Empfehlung: ja, ohne eigenen Schalter.
5. **Reihenfolge:** wie in Abschnitt 13 (Empfehlung) oder das Verschieben zuerst?
