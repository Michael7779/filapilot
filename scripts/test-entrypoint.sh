#!/bin/bash
# Prueft packages/backend/entrypoint.sh mit echtem Linux (Rechte, Besitzer, setpriv), aber ohne Datenbank: psql und pg_dump
# sind nachgebaut. Braucht Root und den Benutzer "node", deshalb im Container ausfuehren:
#   docker run --rm -v "$PWD:/src:ro" node:24-bookworm-slim bash /src/scripts/test-entrypoint.sh
set -euo pipefail
[ "$(id -u)" = "0" ] || { echo "Bitte als root ausfuehren (siehe Kopf der Datei)." >&2; exit 2; }
SRC="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
chmod 755 "$WORK"
mkdir -p "$WORK/bin"
tr -d '\r' <"$SRC/packages/backend/entrypoint.sh" >"$WORK/entrypoint.sh"
printf '#!/bin/sh\ncat "%s/tables"\n' "$WORK" >"$WORK/bin/psql"
# Ersatz fuer pg_dump: schreibt die Zieldatei; liegt "dump-fails" da, bricht er mit halbfertiger Datei ab.
cat >"$WORK/bin/pg_dump" <<INNER
#!/bin/sh
for arg in "\$@"; do case "\$arg" in --file=*) echo "-- dump" >"\${arg#--file=}" ;; esac; done
[ ! -e "$WORK/dump-fails" ]
INNER
chmod +x "$WORK/bin/psql" "$WORK/bin/pg_dump"

fail() { echo "FEHLER: $1" >&2; cat "$WORK/out" >&2 || true; exit 1; }
reset() {
  rm -rf "$WORK/data" "$WORK/dump-fails"
  mkdir -p "$WORK/data/backups" "$WORK/data/backups-alt" "$WORK/data/uploads" "$WORK/data/logs"
  chmod 755 "$WORK/data"
  echo '{"version":"9.9.9"}' >"$WORK/package.json"
  echo 5 >"$WORK/tables"
}
run() {
  env PATH="$WORK/bin:$PATH" FILAPILOT_DATA_DIR="$WORK/data" FILAPILOT_PACKAGE="$WORK/package.json" \
    DATABASE_URL=postgresql://x@localhost/x sh "$WORK/entrypoint.sh" "$@" >"$WORK/out" 2>&1
}
dumps() { find "$WORK/data/backups" -name 'filapilot-db-*' | wc -l; }

reset
echo 0 >"$WORK/tables"
run true || fail "leere Datenbank"
[ "$(dumps)" = "0" ] || fail "eine leere Datenbank wird nicht gesichert"

reset
run id -u || fail "vorhandene Datenbank"
[ "$(dumps)" = "1" ] || fail "vor der neuen Version muss gesichert werden"
grep -qx "$(id -u node)" "$WORK/out" || fail "der Befehl muss ohne Root-Rechte laufen"
run true || fail "zweiter Aufruf"
[ "$(dumps)" = "1" ] || fail "kurz hintereinander wird nur einmal gesichert"

reset
echo 9.9.9 >"$WORK/data/logs/installierte-version"
run true || fail "gleiche Version"
[ "$(dumps)" = "0" ] || fail "ohne Versionswechsel wird nicht gesichert"

reset
echo 9.9.8 >"$WORK/data/logs/installierte-version"
run true || fail "Versionswechsel"
grep -qx "9.9.8" "$WORK/data/backups"/filapilot-version-*.txt || fail "die alte Version muss vermerkt sein"

reset
touch "$WORK/dump-fails"
if run touch "$WORK/data/uploads/gelaufen"; then fail "ohne Sicherung darf der Befehl nicht laufen"; fi
[ ! -e "$WORK/data/uploads/gelaufen" ] || fail "Befehl trotz fehlgeschlagener Sicherung ausgefuehrt"
[ "$(dumps)" = "0" ] || fail "halbfertige Sicherung liegen geblieben"

reset
chown 1234:1234 "$WORK/data/backups"
run id -u || fail "Ordner eines NAS-Benutzers"
grep -qx "1234" "$WORK/out" || fail "die App muss unter dem Besitzer des Sicherungsordners laufen"

reset
echo 9.9.9 >"$WORK/data/logs/installierte-version"
echo alt >"$WORK/data/backups-alt/filapilot-db-alt.sql"
echo alt >"$WORK/data/backups-alt/filapilot-db-doppelt.sql"
echo neu >"$WORK/data/backups/filapilot-db-doppelt.sql"
run true || fail "Umzug"
[ "$(cat "$WORK/data/backups/filapilot-db-alt.sql")" = "alt" ] || fail "alte Sicherung nicht umgezogen"
[ "$(cat "$WORK/data/backups/filapilot-db-doppelt.sql")" = "neu" ] || fail "vorhandene Datei ueberschrieben"
rm "$WORK/data/backups/filapilot-db-alt.sql"
run true || fail "zweiter Start"
[ ! -e "$WORK/data/backups/filapilot-db-alt.sql" ] || fail "der Umzug darf nur einmal laufen"

echo "Startskript: alle Pruefungen bestanden."
