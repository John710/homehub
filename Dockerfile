FROM node:26-alpine AS deps
WORKDIR /app
# better-sqlite3 is a native module: in case there is no prebuild for node:26-alpine
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm ci

# The migrator (scripts/migrate.mjs) loads its drivers directly, outside the
# Next server graph, so the standalone trace cannot include them (drizzle-orm
# itself is bundled by Next, and mysql2's dynamic requires elude the tracer).
# Stage exactly their trees here for the run stage to copy in one piece.
RUN set -e; mkdir /drivers \
 && for p in pg pg-connection-string pg-pool pg-protocol pg-types pgpass pg-int8 postgres-bytea postgres-date postgres-interval split2 mysql2 aws-ssl-profiles generate-function iconv-lite long lru.min sql-escaper safer-buffer is-property better-sqlite3 node-addon-api drizzle-orm; do cp -r "node_modules/$p" /drivers/; done \
 && ls /drivers

FROM node:26-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Next.js reads env when building route handlers. The value is only needed for the
# build and does not reach the runtime image: the run stage does not inherit variables,
# there AUTH_SECRET comes from .env.
ENV AUTH_SECRET=build-only-placeholder-not-a-real-secret
RUN npm run build
# Prune here, not in the run stage: pruning after the COPY would leave the dev
# dependencies in the copied layer, whiteouted but still shipped in the image.
RUN npm prune --omit=dev

FROM node:26-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The shoutrrr CLI, for the notifications channel (the maintained fork, as in FinApp:
# 0.8.0 rejects Gotify 3.x tokens). Checksums are pinned here (not fetched from the
# release) so a tampered release asset is detected, not only a corrupted download.
ARG SHOUTRRR_VERSION=0.22.1
RUN apk add --no-cache --virtual .build-deps wget \
    && ARCH=$(uname -m) \
    && case "$ARCH" in \
         x86_64)  SHOUTRRR_ARCH=amd64;   EXPECTED=c6621f7a34b631705e5e94d33056d6368901495835ad07166034b644a1d46d86 ;; \
         aarch64) SHOUTRRR_ARCH=arm64v8; EXPECTED=f5198eacbc481552e169bb5d67cc9652d19c5494f06720832b0d85fc5eb368b4 ;; \
         armv7l)  SHOUTRRR_ARCH=armhf;   EXPECTED=1e99f7bcd8b60e3bc952381875f8766cba9ac8013144005ebe503587018954ee ;; \
         *) echo "Unsupported arch: $ARCH" && exit 1 ;; \
        esac \
    && wget -qO /tmp/shoutrrr.tar.gz \
         "https://github.com/nicholas-fedor/shoutrrr/releases/download/v${SHOUTRRR_VERSION}/shoutrrr_linux_${SHOUTRRR_ARCH}_${SHOUTRRR_VERSION}.tar.gz" \
    && ACTUAL=$(sha256sum /tmp/shoutrrr.tar.gz | awk '{print $1}') \
    && if [ "$EXPECTED" != "$ACTUAL" ]; then echo "Shoutrrr checksum mismatch" && exit 1; fi \
    && tar -xzf /tmp/shoutrrr.tar.gz -C /usr/local/bin shoutrrr \
    && rm /tmp/shoutrrr.tar.gz \
    && chmod +x /usr/local/bin/shoutrrr \
    && shoutrrr --help >/dev/null \
    && apk del .build-deps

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
