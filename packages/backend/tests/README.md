# Tests

- `unit/` - reine Logik, keine DB.
- `integration/` - echte DB, keine Mocks.
- `security/` - Negativ-Tests gegen eine echte Test-Datenbank.
- `realtime/` - Socket.IO/MQTT-Ereignisse.

## Ausfuehren (in `packages/backend`)

- `pnpm test` - alle Tests, parallel (`tests/run.mjs`).
- `pnpm test tests/security/auth.test.ts` - nur einzelne Dateien.
- `TEST_WORKERS=1` begrenzt auf einen Prozess (z.B. beim Suchen eines Fehlers).

Voraussetzung: der Postgres-Server aus `DATABASE_URL` in `.env.test` laeuft auf diesem Rechner. Das Startskript legt je
gleichzeitigem Prozess eine eigene Datenbank an (`<name>_w1`, `_w2`, ...) und bringt das Schema hinein.

## Regeln

- Jede Testdatei beginnt mit leeren Tabellen und legt selbst an, was sie braucht. Nichts darf davon abhaengen, was eine andere
  Datei hinterlassen hat.
- Testkonten bekommen ihren Passwort-Hash aus `helpers/passwords.ts` (schnell). `hashPassword` der Anwendung ist bewusst
  langsam und kostete sonst den groessten Teil der Laufzeit.
- Dateien, die direkt mit `node --test` ohne `tests/run.mjs` gestartet werden, teilen sich eine Datenbank - dann nur mit
  `--test-concurrency=1`.
