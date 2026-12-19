#!/bin/bash
# Holt neue, FREIGEGEBENE Versionen von FilaPilot (Versionsmarken "v..." auf GitHub) und spielt sie ein. Gedacht fuer den
# Aufgabenplaner der Synology (Benutzer root). Alles, was nur auf "main" liegt, aber keine Marke hat, wird nicht eingespielt.
#
# Vor jeder Aenderung an der Datenbank sichert die neue Version sie selbst (siehe packages/backend/entrypoint.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO_ROOT="$(pwd)"

# Auf Synology laeuft die Aufgabenplanung meist als root, waehrend das Repo per SSH als
# gewoehnlicher Nutzer geklont wurde. Neuere Git-Versionen verweigern bei abweichendem
# Datei-Owner mit "detected dubious ownership" (Exit 128) jeden Zugriff - dieser Eintrag ist
# idempotent und behebt das dauerhaft, unabhaengig vom Klon-Pfad.
if ! git config --global --get-all safe.directory 2>/dev/null | grep -qxF "$REPO_ROOT"; then
  git config --global --add safe.directory "$REPO_ROOT"
fi

# WICHTIG: Alles Weitere steckt in einer Funktion, die unten in EINER Zeile mit "exit" aufgerufen wird. "git merge" schreibt
# waehrend des Laufs eine neue Fassung dieser Datei auf die Platte; so hat bash das ganze Skript vorher eingelesen.

# Sicherungen in einen Freigabeordner legen: Gibt es GENAU EINEN Ordner "FilaPilot_Backup" in den Benutzer-Ordnern, und gehoert er
# einem Administrator der NAS, wird er verwendet (einmalig in die .env eingetragen). Jeder andere kann so keinen eigenen Ordner
# unterschieben, um an die Sicherungen (mit allen Daten) zu kommen.
use_shared_backup_folder() {
  [ -f .env ] || return 0
  if grep -q '^BACKUP_HOST_DIR=' .env; then
    return 0
  fi
  local homes_root="${FILAPILOT_HOMES_ROOT:-/volume*/homes}"
  local found=() candidate owner
  # shellcheck disable=SC2086 -- der Platzhalter soll aufgeloest werden
  for candidate in $homes_root/*/FilaPilot_Backup; do
    [ -d "$candidate" ] || continue
    owner="$(stat -c %U "$candidate")"
    if id -nG "$owner" 2>/dev/null | tr ' ' '\n' | grep -qx "${FILAPILOT_ADMIN_GROUP:-administrators}"; then
      found+=("$candidate")
    fi
  done
  if [ "${#found[@]}" -eq 0 ]; then
    return 0
  fi
  if [ "${#found[@]}" -gt 1 ]; then
    echo "Hinweis: Es gibt mehrere Ordner FilaPilot_Backup - bitte einen mit scripts/set-env.sh BACKUP_HOST_DIR <Pfad> festlegen."
    return 0
  fi
  local target="${found[0]}" file
  for file in backups/filapilot-*; do
    [ -f "$file" ] || continue
    [ -e "$target/$(basename "$file")" ] || cp -p "$file" "$target/"
  done
  printf '\nBACKUP_HOST_DIR=%s\n' "$target" >>.env
  echo "Sicherungen liegen ab jetzt in: $target"
  BACKUP_FOLDER_CHANGED=1
}

main() {
  BACKUP_FOLDER_CHANGED=0
  git fetch --tags --force origin main

  local latest
  latest="$(git tag -l 'v[0-9]*' --sort=-v:refname | head -n 1)"
  if [ -n "$latest" ] && ! git merge-base --is-ancestor "$latest" HEAD; then
    echo "Neue Version gefunden: $latest"
    git merge --ff-only "$latest"
  fi

  use_shared_backup_folder

  local current deployed
  current="$(git rev-parse HEAD)"
  deployed="$(cat .deployed-version 2>/dev/null || true)"
  if [ "$current" = "$deployed" ] && [ "$BACKUP_FOLDER_CHANGED" = "0" ]; then
    echo "Kein Update verfuegbar (bereits auf dem neuesten Stand: $current)."
    return 0
  fi

  # "--pull" holt die Basis-Images bei jedem Build neu, damit Sicherheitsupdates ankommen. Das nginx-Image ist im
  # Frontend-Dockerfile mit Tag und Pruefsumme fest gepinnt; dessen Updates kommen mit neuen FilaPilot-Versionen.
  docker compose build --pull

  # Schema-Abgleich VOR dem Neustart des Backends: sonst liefe der neue Programmcode kurz gegen die alte Datenbank. "run" nutzt
  # das frisch gebaute Image; dessen Start sichert zuerst die Datenbank. Eine datenverlust-traechtige Aenderung lehnt
  # "prisma db push" ab - dann bleibt die bisherige Version in Betrieb (siehe README, Abschnitt Schema-Aenderungen).
  docker compose run --rm backend node_modules/.bin/prisma db push --schema=prisma/schema.prisma

  docker compose up -d
  echo "$current" >.deployed-version

  # Alte, nicht mehr benutzte FilaPilot-Images entfernen (nur die eigenen, andere Anwendungen bleiben unberuehrt).
  docker image prune -f --filter label=com.filapilot.image >/dev/null || echo "Hinweis: Alte Images konnten nicht entfernt werden."

  echo "Update abgeschlossen."
}

main; exit $?
