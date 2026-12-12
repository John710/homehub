# syntax=docker/dockerfile:1
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS notifications
WORKDIR /sender
COPY tools/shoutrrr/go.mod tools/shoutrrr/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY tools/shoutrrr/*.go ./
ARG TARGETARCH
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=linux GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /homehub-shoutrrr .

FROM node:26-alpine AS deps
WORKDIR /app
# better-sqlite3 is a native module: in case there is no prebuild for node:26-alpine
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --fund=false

# The migrator (scripts/migrate.mjs) loads its drivers directly, outside the
# Next server graph, so the standalone trace cannot include them (drizzle-orm
# itself is bundled by Next, and mysql2's dynamic requires elude the tracer).
# Stage exactly their trees here for the run stage to copy in one piece.
COPY scripts/stage-drivers.mjs ./scripts/stage-drivers.mjs
RUN node scripts/stage-drivers.mjs /drivers && \
    rm -rf node_modules/better-sqlite3 && \
    cp -a /drivers/better-sqlite3 node_modules/better-sqlite3
# Prune before tracing too: copying /drivers over a full standalone package later
# would leave its SQLite sources and foreign prebuilds in the earlier image layer.

FROM node:26-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Next.js reads env when building route handlers. The value is only needed for the
# build and does not reach the runtime image: the run stage does not inherit variables,
# there AUTH_SECRET comes from .env.
ENV AUTH_SECRET=build-only-placeholder-not-a-real-secret
# The version this build carries into the footer: CI passes the git tag number
# (with any beta suffix). Empty outside CI: app-version.ts falls back to package.json.
ARG APP_VERSION=
ENV NEXT_PUBLIC_APP_VERSION=$APP_VERSION
RUN npm run build

FROM node:26-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The sender is statically linked; only the CA bundle is needed at runtime.
RUN apk add --no-cache ca-certificates

# GeoLite2 databases for the CrowdSec widget's country/ASN columns, pinned to one
# mirror commit (data: MaxMind GeoLite2, CC BY-SA 4.0). The lookup is offline at runtime.
RUN mkdir -p /app/geoip && \
    wget -q -O /app/geoip/GeoLite2-Country.mmdb "https://raw.githubusercontent.com/K-Faktor/GeoLite2.mmdb/fe22fbd2e9ae3216a3f671939d38d5e60f1a6085/GeoLite2-Country.mmdb" && \
    wget -q -O /app/geoip/GeoLite2-ASN.mmdb "https://raw.githubusercontent.com/K-Faktor/GeoLite2.mmdb/fe22fbd2e9ae3216a3f671939d38d5e60f1a6085/GeoLite2-ASN.mmdb"
COPY --from=notifications /homehub-shoutrrr /usr/local/bin/homehub-shoutrrr

# The standalone output traces only what the server bundle actually imports.
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/messages ./messages
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/drizzle-pg ./drizzle-pg
COPY --from=build /app/drizzle-mysql ./drizzle-mysql
# The migrator's driver trees, staged in the deps stage (see there).
COPY --from=deps /drivers ./node_modules/
VOLUME /app/data
EXPOSE 3000
CMD ["node", "scripts/entrypoint.mjs"]
