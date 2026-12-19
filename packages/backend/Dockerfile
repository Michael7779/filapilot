FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN corepack enable
# Schon beim Installieren noetig: sonst haelt Prisma das System fuer eines mit altem OpenSSL, laedt das falsche Werkzeug und
# will zur Laufzeit (ohne Schreibrecht) nachladen.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

FROM base AS manifests
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/backend/package.json packages/backend/package.json

FROM manifests AS deps
RUN pnpm install --frozen-lockfile --filter @filapilot/backend...

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/backend packages/backend
RUN pnpm --filter @filapilot/shared build
RUN pnpm --filter @filapilot/backend exec prisma generate
RUN pnpm --filter @filapilot/backend build

# Nur, was zum Betrieb gebraucht wird - ohne Compiler, Test- und Entwicklungswerkzeuge.
FROM manifests AS production
RUN pnpm install --frozen-lockfile --prod --filter @filapilot/backend...
COPY packages/backend/prisma packages/backend/prisma
COPY packages/backend/prisma.config.ts packages/backend/prisma.config.ts
RUN pnpm --filter @filapilot/backend exec prisma generate

FROM base AS runtime
LABEL com.filapilot.image="backend"
ENV NODE_ENV=production
# pg_dump wird fuer das Backup-Feature gebraucht (services/backupService.ts) - Client-Major-Version
# muss zur Server-Version aus docker-compose.yml (postgres:17-alpine) passen, deshalb ueber das
# offizielle PGDG-Repo statt der (aelteren) Debian-Bordmittel-Version.
RUN apt-get update && apt-get install -y --no-install-recommends curl gnupg ca-certificates \
  && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/postgresql.gpg \
  && echo "deb [signed-by=/usr/share/keyrings/postgresql.gpg] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update && apt-get install -y --no-install-recommends postgresql-client-17 \
  && apt-get purge -y curl gnupg \
  && apt-get autoremove -y \
  && rm -rf /var/lib/apt/lists/* /etc/apt/sources.list.d/pgdg.list
COPY --from=production /app/node_modules ./node_modules
COPY --from=production /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=production /app/packages/backend/node_modules ./packages/backend/node_modules
# Wird zur Laufzeit von lib/appVersion.ts gelesen (App-Version fuer den Sicherungs-Hinweis bei
# abweichender Version) - ohne diese Datei stuerzt der Server beim Start ab (ENOENT).
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/backend/dist ./packages/backend/dist
COPY --from=build /app/packages/backend/prisma ./packages/backend/prisma
COPY --from=build /app/packages/backend/prisma.config.ts ./packages/backend/prisma.config.ts
COPY --from=build /app/packages/backend/package.json ./packages/backend/package.json
# Zeilenenden sicherheitshalber bereinigen: mit Windows-Zeilenenden wuerde das Skript nicht starten.
COPY packages/backend/entrypoint.sh /usr/local/bin/filapilot-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/filapilot-entrypoint && chmod 755 /usr/local/bin/filapilot-entrypoint
WORKDIR /app/packages/backend
EXPOSE 4000
ENTRYPOINT ["/usr/local/bin/filapilot-entrypoint"]
CMD ["node", "dist/server.js"]
