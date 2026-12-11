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
