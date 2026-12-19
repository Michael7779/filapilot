FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN corepack enable

FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/frontend/package.json packages/frontend/package.json
RUN pnpm install --frozen-lockfile --filter @filapilot/frontend...

FROM deps AS build
COPY tsconfig.base.json CHANGELOG.md CHANGELOG.en.md ./
COPY packages/shared packages/shared
COPY packages/frontend packages/frontend
RUN pnpm --filter @filapilot/shared build
RUN pnpm --filter @filapilot/frontend build

FROM nginx:1.31.11-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8 AS runtime
# nginx:alpine liefert teils eine aeltere brotli-libs mit (1.2.0, CVE-2026-111497), bevor das Basis-Image
# neu gebaut wird. nginx selbst nutzt sie nicht (nicht gelinkt, kein Modul geladen) - das Upgrade
# schliesst die Luecke trotzdem, falls ein eingebundenes Werkzeug (curl, freetype) sie benutzt.
RUN apk upgrade --no-cache brotli-libs
LABEL com.filapilot.image="frontend"
COPY --from=build /app/packages/frontend/dist /usr/share/nginx/html
COPY packages/frontend/nginx.conf /etc/nginx/conf.d/default.conf
# Bewusst nicht unter conf.d: dort wuerde die Datei ausserhalb des Server-Blocks mitgeladen.
COPY packages/frontend/security-headers.conf /etc/nginx/security-headers.conf
EXPOSE 80
