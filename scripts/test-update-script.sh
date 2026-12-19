#!/bin/bash
# Prueft scripts/update-synology.sh ohne echtes Docker und ohne echte NAS: ein Wegwerf-Repository mit Versionsmarken, ein
# Docker-Ersatz, der die Aufrufe mitschreibt, und nachgebaute Benutzer-Ordner. Aufruf (Linux bzw. im Container):
#   bash scripts/test-update-script.sh
set -euo pipefail
SCRIPT="$(cd "$(dirname "$0")" && pwd)/update-synology.sh"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
export HOME="$WORK/home" GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir -p "$HOME" "$WORK/bin" "$WORK/homes"
printf '#!/bin/sh\necho "$@" >> "%s/docker.log"\n' "$WORK" >"$WORK/bin/docker"
chmod +x "$WORK/bin/docker"
export PATH="$WORK/bin:$PATH" FILAPILOT_HOMES_ROOT="$WORK/homes" FILAPILOT_ADMIN_GROUP="$(id -gn)"

fail() { echo "FEHLER: $1" >&2; exit 1; }
commit() { echo "$1" >"$WORK/origin/stand" && git -C "$WORK/origin" add -A && git -C "$WORK/origin" commit -qm "$1"; }
run() { : >"$WORK/docker.log"; bash "$WORK/nas/scripts/update-synology.sh" >"$WORK/out" 2>&1; }

git init -q -b main "$WORK/origin"
mkdir -p "$WORK/origin/scripts" "$WORK/origin/backups"
cp "$SCRIPT" "$WORK/origin/scripts/"
printf '/backups/*\n!/backups/.gitkeep\n.deployed-version\n.env\n' >"$WORK/origin/.gitignore"
touch "$WORK/origin/backups/.gitkeep"
commit eins
git -C "$WORK/origin" tag v0.1.0
git clone -q "$WORK/origin" "$WORK/nas"
echo "FRONTEND_PORT=8090" >"$WORK/nas/.env"
echo "-- alt" >"$WORK/nas/backups/filapilot-db-2026-01-01T00-00-00-000Z.sql"

run || fail "erster Lauf"
grep -q "compose up -d" "$WORK/docker.log" || fail "erster Lauf muss starten"
run || fail "zweiter Lauf"
[ -s "$WORK/docker.log" ] && fail "ohne neue Version darf nichts passieren"

commit zwei-ohne-marke
run || fail "Lauf ohne Marke"
[ -s "$WORK/docker.log" ] && fail "ein Stand ohne Versionsmarke darf nicht eingespielt werden"
[ "$(cat "$WORK/nas/stand")" = "eins" ] || fail "Code ohne Marke uebernommen"

git -C "$WORK/origin" tag v0.2.0
run || fail "Lauf mit neuer Marke"
[ "$(cat "$WORK/nas/stand")" = "zwei-ohne-marke" ] || fail "neue Version nicht uebernommen"
grep -q "compose run" "$WORK/docker.log" || fail "Schema-Abgleich fehlt"

# Docker scheitert: beim naechsten Lauf muss es erneut versucht werden.
commit drei && git -C "$WORK/origin" tag v0.3.0
mv "$WORK/bin/docker" "$WORK/bin/docker.ok"
printf '#!/bin/sh\nexit 1\n' >"$WORK/bin/docker" && chmod +x "$WORK/bin/docker"
run && fail "ein Docker-Fehler muss das Skript abbrechen"
mv "$WORK/bin/docker.ok" "$WORK/bin/docker"
run || fail "Wiederholung"
grep -q "compose up -d" "$WORK/docker.log" || fail "nach einem Fehlschlag muss erneut eingespielt werden"

mkdir -p "$WORK/homes/anna/FilaPilot_Backup"
run || fail "Lauf mit Freigabeordner"
grep -q "^BACKUP_HOST_DIR=$WORK/homes/anna/FilaPilot_Backup$" "$WORK/nas/.env" || fail "Ordner nicht eingetragen"
ls "$WORK/homes/anna/FilaPilot_Backup"/filapilot-db-*.sql >/dev/null || fail "alte Sicherung nicht umgezogen"
grep -q "compose up -d" "$WORK/docker.log" || fail "nach dem Ordnerwechsel muss neu gestartet werden"
grep -q "^FRONTEND_PORT=8090$" "$WORK/nas/.env" || fail ".env beschaedigt"

sed -i '/^BACKUP_HOST_DIR=/d' "$WORK/nas/.env"
mkdir -p "$WORK/homes/bert/FilaPilot_Backup"
run || fail "Lauf mit zwei Ordnern"
grep -q "^BACKUP_HOST_DIR=" "$WORK/nas/.env" && fail "bei zwei Ordnern darf keiner gewaehlt werden"

rm -rf "$WORK/homes/bert"
FILAPILOT_ADMIN_GROUP=gibt-es-nicht run || fail "Lauf ohne Administrator"
grep -q "^BACKUP_HOST_DIR=" "$WORK/nas/.env" && fail "Ordner eines Nicht-Administrators darf nicht verwendet werden"

echo "Update-Skript: alle Pruefungen bestanden."
