#!/bin/sh
# Startet jeden Befehl im Backend-Container (auch "docker compose run ... prisma db push" aus dem Update-Skript):
#   1. Sichert die Datenbank, BEVOR eine neue Version etwas daran aendert. Klappt das nicht, bricht der Aufruf ab -
#      das Update-Skript startet dann nichts neu und die bisherige Version laeuft weiter.
#   2. Zieht Sicherungen aus dem frueheren Docker-Volume einmalig in den eingebundenen Sicherungsordner um.
#   3. Gibt die Root-Rechte ab und fuehrt den Befehl als gewoehnlicher Benutzer aus.
set -eu

# Die beiden Variablen setzt nur der Test (scripts/test-entrypoint.sh); im Container gelten die Standardwerte.
DATA="${FILAPILOT_DATA_DIR:-/data}"
BACKUPS="$DATA/backups"
OLD_BACKUPS="$DATA/backups-alt"
UPLOADS="$DATA/uploads"
LOGS="$DATA/logs"
MARKER="$LOGS/installierte-version"

if [ "$(id -u)" != "0" ]; then
  exec "$@"
fi

# Heimatordner fuer psql/pg_dump/prisma ohne Root-Rechte.
export HOME=/tmp
mkdir -p "$BACKUPS" "$UPLOADS" "$LOGS"
version="$(node -p 'require(process.argv[1]).version' "${FILAPILOT_PACKAGE:-/app/package.json}")"

# Gehoert der Sicherungsordner einem Benutzer der NAS, arbeitet die App unter dessen Kennung (er kann die Dateien dann selbst
# oeffnen). Gehoert er root (frisch angelegt), unter dem Benutzer "node" aus dem Image.
run_uid="$(stat -c %u "$BACKUPS")"
run_gid="$(stat -c %g "$BACKUPS")"
if [ "$run_uid" = "0" ]; then
  run_uid="$(id -u node)"
  run_gid="$(id -g node)"
  chown "$run_uid:$run_gid" "$BACKUPS"
fi

as_app() {
  setpriv --reuid="$run_uid" --regid="$run_gid" --clear-groups "$@"
}

# Einmaliger Umzug aus dem alten Volume: kopieren (nie ueberschreiben), das Original bleibt dort als Reserve liegen.
if [ -d "$OLD_BACKUPS" ] && [ ! -e "$OLD_BACKUPS/.umgezogen" ]; then
  for file in "$OLD_BACKUPS"/filapilot-*; do
    [ -f "$file" ] || continue
    target="$BACKUPS/$(basename "$file")"
    [ -e "$target" ] || cp -p "$file" "$target"
    chown "$run_uid:$run_gid" "$target"
  done
  touch "$OLD_BACKUPS/.umgezogen"
fi

chown -R "$run_uid:$run_gid" "$UPLOADS" "$LOGS"

# Manche NAS-Ordner verbieten den Zugriff ueber eigene Freigabe-Regeln - dann lieber mit Root-Rechten weiterlaufen als gar nicht.
if ! as_app test -w "$BACKUPS"; then
  echo "WARNUNG: Der Sicherungsordner ist fuer Benutzer $run_uid nicht beschreibbar - FilaPilot laeuft mit Root-Rechten." >&2
  run_uid=0
  run_gid=0
fi

if [ "$(cat "$MARKER" 2>/dev/null || true)" != "$version" ] && [ -n "${DATABASE_URL:-}" ]; then
  # Innerhalb einer halben Stunde nicht doppelt sichern (Update-Befehl und Neustart folgen kurz aufeinander).
  recent="$(find "$LOGS" -name "vor-update-$version" -mmin -30 2>/dev/null || true)"
  if [ -z "$recent" ]; then
    tables="$(as_app psql "$DATABASE_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
    if [ "$tables" -gt 0 ]; then
      stamp="$(date -u +%Y-%m-%dT%H-%M-%S-%3NZ)"
      dump="$BACKUPS/filapilot-db-$stamp.sql"
      echo "Neue Version $version: sichere zuerst die Datenbank nach $dump"
      if ! as_app pg_dump "$DATABASE_URL" --no-owner --file="$dump.teil"; then
        as_app rm -f "$dump.teil"
        echo "FEHLER: Die Sicherung vor dem Update ist fehlgeschlagen - es wird nichts geaendert." >&2
        exit 1
      fi
      as_app mv "$dump.teil" "$dump"
      # Damit die Liste der Sicherungen zeigt, aus welcher Version der Stand stammt (sofern schon bekannt).
      [ ! -s "$MARKER" ] || as_app cp "$MARKER" "$BACKUPS/filapilot-version-$stamp.txt"
      as_app touch "$LOGS/vor-update-$version"
    fi
  fi
fi

exec setpriv --reuid="$run_uid" --regid="$run_gid" --clear-groups "$@"
