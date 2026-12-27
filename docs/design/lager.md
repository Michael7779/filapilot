# Design: Mehrere Lager (Multi-Filamentverwaltung)

Stand: abgestimmt am 2026-09-26 (Annahmen 1-5 entschieden, siehe Abschnitt 11) und umgesetzt in Version 0.13.0. Ziel-Version: 0.13.0. Der Import aus der Bambu-Cloud (0.14.0) ist ein eigenes Design
und baut auf diesem auf.

## 1. Ziel

Ein Team kann mehrere getrennte Filament-Bestände führen, z. B. "Werkstatt", "Büro", "Makerspace". Jedes **Lager** hat
eigene Spulen, eigene Drucker, ein eigenes Dashboard und eine eigene Statistik sowie eigene Mitglieder mit Rechten.
Der Katalog (Hersteller, Materialien), die Benutzerkonten, E-Mail-Einstellungen und Sicherungen bleiben gemeinsam.

Entscheidungen des Nutzers (2026-09-26):
- Lager sind **geteilt mit Mitgliedern**, nicht privat pro Benutzer.
- Jeder **Drucker gehört zu genau einem Lager** (dort liegen Verbindung und Bambu-Konto) und kann ab 0.81.0 mit weiteren Lagern geteilt werden.
- Lager lassen sich **frei benennen** (Name frei wählbar, mehrere pro Installation).
- Es bleibt bei **einem Server / einem Team** - keine Mandantentrennung mit eigenen Benutzern und Einstellungen
  (CLAUDE.md: "kein Multi-Tenant").
- Der spätere Import aus der Bambu-Cloud erfolgt **pro Lager**.

## 2. Begriffe

| Begriff | Bedeutung |
|---|---|
| Lager (Code: `Inventory`) | Ein benannter Filament-Bestand mit Mitgliedern |
| Mitglied | Benutzer mit einer Rolle in einem Lager |
| Besitzer (`OWNER`) | verwaltet das Lager (umbenennen, Mitglieder, löschen) und darf alles bearbeiten |
| Bearbeiter (`EDITOR`) | Spulen anlegen, ändern, löschen, verschieben |
| Betrachter (`VIEWER`) | nur ansehen |
| Admin (Rolle der Installation) | sieht und verwaltet **alle** Lager (wie Besitzer überall), ohne Mitglied sein zu müssen |

## 3. Datenmodell

Neue Tabellen (beide hängen an bestehenden Modellen, wie CLAUDE.md verlangt):

```prisma
model Inventory {
  id        String            @id @default(uuid())
  name      String                                   // eindeutig ohne Beachtung der Groß-/Kleinschreibung (Code-Prüfung)
  color     String            @default("#2F6FED")   // Farbpunkt im Umschalter, nur aus fester Palette
  createdAt DateTime          @default(now())
  members   InventoryMember[]
  spools    Spool[]
  printers  Printer[]
  @@map("inventories")
}

model InventoryMember {
  id          String        @id @default(uuid())
  inventoryId String
  inventory   Inventory     @relation(fields: [inventoryId], references: [id], onDelete: Cascade)
  userId      String
  user        User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  role        InventoryRole                            // OWNER | EDITOR | VIEWER
  createdAt   DateTime      @default(now())
  @@unique([inventoryId, userId])
  @@index([userId])
  @@map("inventory_members")
}
```

Änderungen an bestehenden Tabellen:
- `Spool.inventoryId` und `Printer.inventoryId` (Fremdschlüssel auf `Inventory`, `onDelete: Restrict` als Sicherung:
  Das Löschen eines Lagers räumt seinen Inhalt ausdrücklich und in einer Transaktion auf, siehe Abschnitt 4).
- `AuditLog.inventoryId` (optional, ohne Fremdschlüssel wie `userId`, damit Einträge nach dem Löschen lesbar bleiben)
  plus `inventoryName` als Momentaufnahme; Index auf `inventoryId`.
- `PrintJob` und `AmsSlotAssignment` bekommen **keine** eigene Spalte: Das Lager ergibt sich aus Drucker bzw. Spule.
  Beim späteren Zuordnen eines AMS-Fachs wird geprüft, dass Spule und Drucker im selben Lager liegen.
- `Manufacturer`, `Material`, `Settings`, `Session`: unverändert.

**Migration bestehender Daten** (die Datenbank wird per `prisma db push` abgeglichen, das keine Daten umschreiben kann,
und eine neue Pflichtspalte auf gefüllten Tabellen würde es ablehnen, siehe früherer Fehler bei `manufacturerId`):
- `inventoryId` ist in der Datenbank zunächst **optional** (`String?`). Beim Start legt `ensureDefaultInventory()`
  (wie der bestehende `ensureCatalog()`) ein Lager **"Hauptlager"** an, falls es noch keines gibt, ordnet alle Spulen und
  Drucker ohne Lager diesem zu und macht **alle bestehenden Benutzer zu Mitgliedern**: Admins als Besitzer, alle anderen
  als Bearbeiter. Dadurch ändert sich für bestehende Installationen zunächst nichts.
- Der Code schreibt nie mehr eine Spule oder einen Drucker ohne Lager (Zod + Service). **Seit 0.42.0 ist die Spalte Pflicht**
  (NOT NULL), die Zuordnung lagerloser Zeilen beim Start entfällt.
- Das Backup enthält die neuen Tabellen. Eine ältere Sicherung (vor 0.13.0) ließ sich ursprünglich weiter wiederherstellen
  (`ensureDefaultInventory()` füllte die fehlenden Lager). **Seit 0.42.0 nicht mehr:** Mit dem Pflichtfeld lässt sich ein Dump
  ohne Lager-Tabelle nicht mehr ins Schema überführen; die Wiederherstellung weist ihn vorab ab (siehe `docs/requirements/lager.md` R14).
- Neue Benutzer werden **nicht** automatisch Mitglied. Ein Besitzer oder Admin fügt sie hinzu. Einzige Ausnahme: Wer ein
  Lager anlegt, wird dessen Besitzer.

## 4. Rechte (serverseitig)

Zentrale Hilfsfunktion `resolveInventoryAccess(user, inventoryId)` liefert die Rolle (Admin = `OWNER`) oder **nichts**.
Ohne Zugriff antwortet der Server mit **404**, nicht mit 403, damit niemand erkennt, dass ein fremdes Lager existiert.

| Aktion | Mindest-Rolle |
|---|---|
| Lager ansehen, Spulen/Drucker/Statistik lesen | `VIEWER` |
| Spule anlegen, ändern, löschen, Foto ändern | `EDITOR` |
| Spule in anderes Lager verschieben | `EDITOR` im Quell- **und** Ziel-Lager |
| Lager umbenennen, Farbe, Mitglieder verwalten | `OWNER` |
| Lager samt Inhalt löschen (mit Bestätigung durch Eintippen des Lager-Namens) | `OWNER` |
| Neues Lager anlegen | jeder angemeldete Benutzer (wird Besitzer) |
| Drucker anlegen/ändern/löschen | `OWNER` des Lagers (oder Admin). Der Zugangscode wird nie angezeigt, auch Besitzern nicht |
| Drucker-Live-Status lesen | `VIEWER` des zugehörigen Lagers |

Schutzregeln: Das letzte `OWNER`-Mitglied eines Lagers kann sich nicht selbst entfernen oder herabstufen (außer ein Admin
übernimmt); ein Benutzer wird beim Löschen seines Kontos aus allen Lagern entfernt (ein Lager ohne Besitzer bleibt für
Admins verwaltbar).

**Lager löschen:** nur `OWNER`/Admin und nur, wenn im Body der exakte Lager-Name mitgeschickt wird (sonst 400). In einer
Transaktion werden Druckaufträge, AMS-Zuordnungen, Spulen (samt Foto-Dateien), Drucker, Mitgliedschaften und das Lager
gelöscht; die Oberfläche zeigt vorher, wie viele Spulen und Drucker betroffen sind, und ein Eintrag im Protokoll hält es
fest. Empfehlung dort: vorher eine Sicherung erstellen.

**Sicherheitshinweis Drucker:** Besitzer geben IP-Adresse und Zugangscode eines Druckers ein; der Server verbindet sich
dorthin (MQTT, Port 8883). Das ist für Mitglieder eines Teams vertretbar, gilt aber als Vertrauensentscheidung: Wer
Besitzer wird, kann den Server zu Verbindungen im lokalen Netz veranlassen.

## 5. Schnittstellen (API)

Bestehende Pfade bleiben, bekommen aber einen Lager-Bezug (die eigene Oberfläche ist der einzige Client):

| Route | Änderung |
|---|---|
| `GET /api/spools?inventoryId=<id>` | Pflicht-Parameter; `inventoryId=all` liefert die Spulen **aller Lager, in denen man Mitglied ist**, mit `inventoryId` und `inventoryName` (Nur-Lesen-Übersicht) |
| `POST /api/spools` | `inventoryId` im Body, Rolle `EDITOR` |
| `GET/PATCH/DELETE /api/spools/:id`, `/api/spools/:id/photo` | Lager der Spule wird geladen und geprüft; `PATCH` darf `inventoryId` ändern (Verschieben) |
| `GET /api/printers?inventoryId=<id>` | analog; Anlegen/Ändern/Löschen: `OWNER` des Lagers oder Admin (Anlegen mit `inventoryId`) |
| `GET /api/inventories` | eigene Lager mit Rolle und Kennzahlen (Anzahl Spulen); Admin: alle |
| `POST /api/inventories` | anlegen (Name, Farbe) |
| `PATCH /api/inventories/:id` | umbenennen/Farbe (`OWNER`) |
| `DELETE /api/inventories/:id` | samt Inhalt löschen (`OWNER`), Body `{ confirmName }` |
| `GET /api/inventories/:id/member-candidates` | Benutzer, die noch nicht Mitglied sind (nur Name), für Besitzer |
| `GET/POST/PATCH/DELETE /api/inventories/:id/members[/:userId]` | Mitglieder (`OWNER`) |
| `GET /api/audit-log?inventoryId=` | zusätzlicher Filter (Admin) |

Die Statistik rechnet weiterhin in der Oberfläche aus der Spulenliste des gewählten Lagers (bzw. aller).

**Live-Status (Socket.IO):** Beim Verbinden tritt jeder Client den Räumen `inventory:<id>` seiner Lager bei;
Druckerstatus wird nur in den Raum des Druckers gesendet (statt an alle). Die vorhandene Minuten-Prüfung der Verbindungen
gleicht Räume nach Mitgliedschaftsänderungen ab.

## 6. Oberfläche

- **Umschalter** oben in der Seitenleiste (Farbpunkt, Name, Liste der Lager, Eintrag "Alle Lager"). Auf dem Handy in
  der Kopfzeile. Das zuletzt gewählte Lager wird im Browser gemerkt (`localStorage`); bei ungültiger Auswahl gilt das
  erste Lager.
- Wer nur in **einem** Lager ist, sieht dessen Namen ohne Auswahlliste (nur der Weg "Neues Lager" bleibt in den
  Einstellungen).
- **"Alle Lager"**: Dashboard mit Zahlen je Lager und Summen (nur lesen, Bearbeiten erst nach Wechsel in ein Lager).
- **Einstellungen → Lager** (jeder Angemeldete sieht seine Lager, Besitzer/Admin verwalten): Liste, anlegen, umbenennen,
  Farbe aus fester Palette, Mitglieder mit Rolle (Auswahlliste alphabetisch sortiert), Lager samt Inhalt löschen mit
  Bestätigung (Namen eintippen, Anzeige der betroffenen Spulen/Drucker).
- Drucker anlegen/ändern zeigt sich Besitzern und Admins im gewählten Lager (nicht mehr nur Admins).
- Spulenkarte: Aktion "In anderes Lager verschieben" (Auswahlliste der Lager mit Bearbeiter-Recht).
- Die Anzeige passt sich an: Betrachter sehen keine Bearbeiten-Knöpfe (die Prüfung passiert zusätzlich serverseitig).
- Texte über i18n (DE/EN), Mobile aus denselben Komponenten.

## 7. Threat-Model (Backend-Route, Persistenz, Schema-Änderung)

1. **Wer könnte das missbrauchen?** Ein angemeldeter Benutzer ohne Mitgliedschaft, der Spulen, Drucker, Fotos oder
   Live-Status eines fremden Lagers lesen oder ändern will (IDs raten, `inventoryId=all` oder `inventoryId` fälschen);
   ein Betrachter, der schreiben will; ein Bearbeiter, der Mitglieder verwalten oder ein Lager löschen will; ein Anonymer.
2. **Was muss serverseitig erzwungen werden?** Bei **jeder** Route wird die Rolle aus der Datenbank über die
   Mitgliedschaft berechnet (`resolveInventoryAccess`), nie aus dem Client; ohne Zugriff 404; bei Einzelobjekten (`/:id`,
   Foto) wird das Lager des Objekts geladen und geprüft, nicht das vom Client gemeldete; Verschieben braucht `EDITOR` in
   beiden Lagern; `inventoryId=all` filtert per Mitgliedschaft; Live-Status nur in Lager-Räume; Zod für alle Eingaben
   (UUID, Name-Länge, Farbe aus Palette); Lager-Name eindeutig; kein Löschen nicht leerer Lager; letzter Besitzer geschützt.
3. **Welche Negativ-Tests prüfen das?** Siehe Abschnitt 9 (u. a. "Benutzer X ohne Mitgliedschaft liest/ändert/löscht
   Spule in Lager Y → 404", "Betrachter legt Spule an → 403", "Bearbeiter fügt Mitglied hinzu → 403", "`inventoryId=all`
   enthält kein fremdes Lager", "Socket-Client erhält keinen Status eines fremden Lagers").

## 8. Umsetzung in Schritten (jeweils Test zuerst, dann Code, dann lokal committen)

1. **Schema + Zugriffslogik:** neue Tabellen, `ensureDefaultInventory()`, `resolveInventoryAccess`, Tests der Migration.
2. **Lager-Routen** (`/api/inventories`, Mitglieder) mit Negativ-Tests.
3. **Spulen und Fotos** auf Lager umstellen (bestehende Tests anpassen, neue Negativ-Tests).
4. **Drucker und Live-Status** (Räume) umstellen.
5. **Protokoll** (`inventoryId` in Einträgen, Filter).
6. **Oberfläche:** Store, Umschalter, "Alle Lager", Spulen/Drucker/Statistik/Dashboard je Lager.
7. **Einstellungen → Lager** und Verschieben-Aktion.
8. **Dokumentation:** Anforderungen, Änderungsverlauf, Installationsanleitung (Abschnitt "Lager"), Version 0.13.0.

Vor dem Freigeben: Typecheck, Lint, alle Tests, echter Durchlauf im Browser (zwei Benutzer, zwei Lager, Rechte prüfen).

## 9. Testplan (Auswahl der Negativ-Tests, `tests/security/inventories.test.ts` u. a.)

- Ohne Login → 401 auf allen Lager-Routen; `mustChangePassword` → 403.
- Kein Mitglied → 404 bei Lager, Spulenliste, Spule (lesen/ändern/löschen), Foto, Mitgliederliste.
- Betrachter → 403 bei Spule anlegen/ändern/löschen/Foto; Bearbeiter → 403 bei Mitglieder verwalten, umbenennen, löschen.
- Verschieben: nur mit `EDITOR` in beiden Lagern (sonst 404/403), Ziel-Lager unbekannt → 404.
- `inventoryId=all` zeigt nur eigene Lager; Admin sieht alle.
- Lager löschen: ohne exakten Namen → 400, Bearbeiter/Betrachter → 403, fremd → 404; mit Namen räumt es Spulen, Drucker, Fotos, Mitgliedschaften auf. Letzten Besitzer entfernen → 409; doppelter Name (Groß-/Kleinschreibung) → 409.
- Drucker anlegen/ändern/löschen: Besitzer und Admin ja, Bearbeiter/Betrachter 403, fremdes Lager 404.
- Benutzer löschen entfernt Mitgliedschaften; Lager-Name/Farbe/Rolle-Eingaben werden validiert (400).
- Migration: bestehende Spulen/Drucker landen im "Hauptlager", bestehende Benutzer als Mitglieder; zweiter Start ändert nichts.
- Socket: Client ohne Mitgliedschaft erhält keinen Status; nach Entzug der Mitgliedschaft nach spätestens einer Minute nicht mehr.

## 10. Bewusst nicht enthalten / später

- Import aus der Bambu-Cloud (0.14.0, pro Lager, einmaliger Import mit Vorschau).
- Eigene Kataloge pro Lager (Hersteller/Materialien bleiben gemeinsam).
- Lager-spezifische Benachrichtigungen, Einladungen per E-Mail-Link, Archivieren statt Löschen.
- Ein Drucker für mehrere Lager (damals: fest ein Lager; ab 0.81.0 durch „Mit Lager teilen“ ersetzt, siehe unten).

## 11. Entschiedene Annahmen (2026-09-26)

1. Jeder angemeldete Benutzer darf ein Lager anlegen und wird dessen Besitzer. **Entschieden: ja, jeder.**
2. Ein Lager lässt sich samt Inhalt löschen, mit Bestätigung. **Entschieden: Löschen mit Bestätigung (Namen eintippen).**
3. Drei Rollen (Besitzer, Bearbeiter, Betrachter). **Entschieden: ja.**
4. Bestehende Benutzer werden Mitglieder des Hauptlagers (Admins Besitzer, andere Bearbeiter). **Entschieden: ja.**
5. Drucker anlegen und verwalten. **Entschieden: jeder Besitzer und die Admins, nicht nur Admins.**

## Nachtrag 0.81.0: Drucker mit Lagern teilen

Anlass: Ein Drucker steht in einem Haushalt, zwei Personen führen ihre Spulen getrennt. Denselben Drucker zweimal anzulegen geht nicht (eine Seriennummer, eine Verbindung, sonst würde doppelt gebucht).

- Der Drucker bleibt in seinem Lager; `printer_shares` nennt die mitnutzenden Lager. Teilen darf, wer Besitzer beider Lager ist.
- Ein AMS-Fach hält eine Spule aus einem der Lager. Verbrauch und Druckauftrag zählen im Lager der Spule.
- Das Bambu-Konto des Drucker-Lagers hält auch verschobene und in mitnutzenden Lagern angelegte Spulen aktuell (`Spool.bambuAccountInventoryId`).
- Neue Cloud-Spulen werden bei geteiltem Drucker immer nachgefragt (vorhandene Spule oder Ziel-Lager).
- Verbindung, Kamera-Einrichtung, Verschieben und Löschen bleiben beim Lager des Druckers.

Anforderungen: R59 bis R64 in [printers.md](../requirements/printers.md).
