# Verbundene Installationen

Entwurf und Begründungen: [docs/design/instanzen-verbinden.md](../design/instanzen-verbinden.md). Begriffe: **Gastgeber** gibt etwas
frei, **Mitnutzer** ist die Installation bzw. Person, die es mitbenutzt.

## Verbindung und Freigaben

| ID | Anforderung | Status | Test |
|---|---|---|---|
| V1 | Nur Admins sehen und verwalten Verbindungen; anonym 401, ohne Admin-Rolle 403 | erfüllt | `tests/security/peerConnection.test.ts` |
| V2 | Ein Admin erzeugt einen Einladungscode (einmal verwendbar, 24 Stunden gültig); die andere Installation löst ihn ein | erfüllt | `tests/security/peerConnection.test.ts` |
| V3 | Als Adresse nur `https://`, `http://` nur im privaten Netz; keine Zugangsdaten, kein Pfad | erfüllt | `tests/security/peerConnection.test.ts` |
| V4 | Zugangsschlüssel liegen beim Gastgeber nur als Prüfsumme und beim Mitnutzer verschlüsselt vor und verlassen den Server nicht | erfüllt | `tests/security/peerConnection.test.ts` |
| V5 | Je Person: Lager (ansehen oder bearbeiten, nie Besitzer), Drucker, Kamera (Standard aus), Kammerlicht, Sammelbestellungen | erfüllt | `tests/security/peerConnection.test.ts` |
| V6 | Für die Gegenstelle gibt es nur ausdrücklich erlaubte Routen, alles andere antwortet 404 | erfüllt | `tests/security/peerConnection.test.ts` |
| V7 | Gastkonten können sich nicht anmelden, kein Passwort zurücksetzen und erscheinen nicht in Konto- oder Mitglieder-Auswahlen | erfüllt | `tests/security/peerConnection.test.ts` |
| V8 | Angehaltene oder getrennte Verbindungen und entfernte Personen verlieren den Zugriff sofort; mit der Verbindung verschwinden ihre Gastkonten | erfüllt | `tests/security/peerConnection.test.ts` |
| V9 | Änderungen von Gästen stehen mit Name und Installation im Änderungsprotokoll | erfüllt | `tests/security/peerConnection.test.ts` |

## Fremdes Lager und Drucker

| ID | Anforderung | Status | Test |
|---|---|---|---|
| V10 | Die mitnutzende Installation reicht Aufrufe ihrer freigeschalteten Konten an den Gastgeber weiter (andere Konten 404) | erfüllt | `tests/integration/peerProxy.test.ts`, `tests/security/peerConnection.test.ts` |
| V11 | Weitergereicht werden nur JSON, geprüfte Bilder und Dateien zum Herunterladen; Adressfelder nur als `https` bzw. eigener Foto-Pfad | erfüllt | `tests/integration/peerProxy.test.ts` |
| V12 | Ist der Gastgeber nicht erreichbar, kommt eine verständliche Meldung (502), ohne die eigene Anmeldung zu verwerfen | erfüllt | `tests/integration/peerProxy.test.ts` |
| V13 | Gäste sehen weder Drucker-IP noch Seriennummer und bei geteilten Druckern fremde Fächer nur als belegt | erfüllt | `tests/security/peerConnection.test.ts` |

## Sammelbestellung über Installationen

| ID | Anforderung | Status | Test |
|---|---|---|---|
| V14 | Gäste sehen in der Sammelbestellung keine Kontenliste und tragen nur unter eigenem Namen ein | erfüllt | `tests/security/groupOrder.test.ts` |
| V15 | Gäste ändern und löschen nur eigene Artikel; mit „mitverwalten" auch Status, Preis, Bestellliste und Versand, nie fremden Inhalt | erfüllt | `tests/security/groupOrder.test.ts` |
| V16 | Noch nicht übernommene Artikel von Gästen bleiben beim Abschließen und Leeren stehen und werden nicht zum Anlegen im eigenen Bestand vorgeschlagen | erfüllt | `tests/security/groupOrder.test.ts` |
| V17 | Eigene Artikel lassen sich genau einmal als Spulen in ein eigenes Lager übernehmen | erfüllt | `tests/security/groupOrder.test.ts` |
| V18 | Eigene Wünsche (Filament und SizzleBrothers) lassen sich in die Sammelbestellung schicken; hier werden sie erst danach entfernt | erfüllt | `tests/security/groupOrder.test.ts` |

## Spulen und Lager verschieben

| ID | Anforderung | Status | Test |
|---|---|---|---|
| V19 | Einzelne Spulen braucht „bearbeiten", ganze Lager und Drucker „Besitzer"; über eine Verbindung nur Admins | erfüllt | `tests/security/transfers.test.ts` |
| V20 | Während des Verschiebens sind die Spulen gesperrt (Ändern, Löschen, Archivieren, Wiegen, Trocknen, Foto, Verschieben, AMS, Abgleich); Abbrechen gibt sie frei | erfüllt | `tests/security/transfers.test.ts` |
| V21 | Abgegebene Spulen bleiben als Eintrag für die Statistik und lassen sich nicht wiederherstellen; abgegebene Drucker werden ausgeblendet | erfüllt | `tests/security/transfers.test.ts` |
| V22 | Per Datei und über die Verbindung; ankommende Spulen erst nach Bestätigung, dieselbe Übergabe nie doppelt | erfüllt | `tests/security/transfers.test.ts` |
| V23 | Kein Drucker-Zugangscode im Paket; die Cloud-Kennung nur bei gemeinsamem Bambu-Konto | erfüllt | `tests/security/transfers.test.ts` |
| V24 | Zurückkehrende Spulen beleben ihren alten Eintrag, nur mit Bearbeiten-Recht in dessen Lager | erfüllt | `tests/security/transfers.test.ts` |
| V25 | Nach dem Wiederherstellen einer Sicherung bleiben alle Verbindungen aus, bis ein Admin sie einschaltet | erfüllt | `tests/integration/restoreService.test.ts` |

## Oberfläche

| ID | Anforderung | Status | Test |
|---|---|---|---|
| V26 | Der Lager-Umschalter zeigt die Lager verbundener Installationen getrennt nach Installation; ist sie nicht erreichbar, erscheinen wieder die eigenen | erfüllt | `tests/unit/connectionsUi.test.tsx` |
| V27 | Umgeleitet werden nur die Aufrufe der Lager- bzw. Wunschlisten-Seiten; Einstellungen und Konto bleiben immer bei der eigenen Installation | erfüllt | `tests/unit/apiPath.test.ts` |
| V28 | Bei fremden Lagern und Listen ist nur bedienbar, was freigegeben ist (belegte Fächer, fremde Wünsche, Bestellliste beim Gastgeber) | erfüllt | `tests/unit/connectionsUi.test.tsx` |
| V29 | Abgegebene Spulen heißen „abgegeben", lassen sich nicht wiederherstellen und zählen nicht zum Bestand des Lagers | erfüllt | `tests/unit/connectionsUi.test.tsx`, `tests/security/transfers.test.ts` |
| V30 | Eine Umzugsdatei wird vor dem Einspielen geprüft; fremde Dateien und eingeschleuste Fotos werden abgewiesen | erfüllt | `tests/unit/connectionsUi.test.tsx` |
