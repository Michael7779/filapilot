# FilaPilot auf einer zweiten Synology – Kurzanleitung

Du brauchst DSM 7 und ein Administrator-Konto. Erklärungen und Fehlerhilfe stehen in der
[ausführlichen Anleitung](https://github.com/Michael7779/filapilot/blob/main/docs/installation/synology.md).

## 1. Pakete

Im **Paketzentrum** installieren: **Container Manager** und **Git Server**.

## 2. Laden und einrichten

**Systemsteuerung → Aufgabenplaner → Erstellen → Geplante Aufgabe → Benutzerdefiniertes Skript**, Benutzer **root**,
Zeitplan **Nicht wiederholen**. Speichern und mit **Ausführen** einmal starten:

```
cd /volume1/docker
git clone https://github.com/Michael7779/filapilot.git filapilot
cd filapilot
bash scripts/init-env.sh
```

Im Ergebnis der Aufgabe (**Aktion → Ergebnis anzeigen**) stehen Adresse und Port. Beides merken.

## 3. Starten

**Container Manager → Projekt → Erstellen:** Name `filapilot`, Pfad `docker/filapilot`, die vorhandene
`docker-compose.yml` verwenden, kein Web-Portal, **Fertig**. Warten, bis unten `Exit Code: 0` steht (5–15 Minuten).

Dann sofort die Adresse aus Schritt 2 im Browser öffnen und den ersten Administrator anlegen.

## 4. Updates

Zweite Aufgabe wie in Schritt 2, aber mit Zeitplan **täglich** (Uhrzeit z. B. 03:30):

```
cd /volume1/docker/filapilot
bash scripts/update-synology.sh
```

## 5. Zugriff von außen (nur, wenn diese DiskStation etwas freigeben soll)

1. **Systemsteuerung → Externer Zugriff → DDNS:** Adresse anlegen, z. B. `filapilot.meinefamilie.synology.me`.
2. **Sicherheit → Zertifikat:** für diese Adresse ein Zertifikat von Let's Encrypt abrufen.
3. **Anmeldeportal → Erweitert → Reverse-Proxy:** Quelle HTTPS, deine Adresse, Port 443 (oder 9443). Ziel HTTP,
   `localhost`, Port aus Schritt 2. Unter **Benutzerdefinierte Kopfzeile** die Vorlage **WebSocket** hinzufügen.
4. **Sicherheit → Zertifikat → Einstellungen:** der neuen Adresse das Zertifikat zuweisen.
5. Im Router denselben Port (TCP) an die DiskStation weiterleiten.
6. FilaPilot die Adresse mitteilen: eine weitere Aufgabe wie in Schritt 2 anlegen (Benutzer **root**, **Nicht wiederholen**)
   und einmal **Ausführen** (bei Port 9443 mit `:9443` am Ende):

```
cd /volume1/docker/filapilot
bash scripts/set-env.sh FRONTEND_ORIGIN https://filapilot.meinefamilie.synology.me
docker compose up -d
```

## 6. Verbinden

Beide Installationen brauchen mindestens Version 0.85.0. Alles unter **Einstellungen → Verbindungen**.

1. Die Seite, die etwas freigibt (dafür Schritt 5 nötig): **Einladen**, Code erzeugen.
2. Die andere Seite: **Code eingeben**, dann unter **Konten wählen** die Benutzer festlegen.
3. Die freigebende Seite: je Person auf **Freigaben** einstellen, was sie sehen darf.

Spulen verschiebst du an derselben Stelle unter **Spulen umziehen**, über die Verbindung oder per Datei.
