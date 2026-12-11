FROM node:26-alpine AS deps
WORKDIR /app
# better-sqlite3 is a native module: in case there is no prebuild for node:26-alpine
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm ci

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
ENV NODE_ENV=production
# Only what the runtime reads: the built app, production node_modules, public
# assets, messages, the entrypoint/migrator scripts and the migration folders.
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/messages ./messages
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/drizzle-pg ./drizzle-pg
COPY --from=build /app/drizzle-mysql ./drizzle-mysql
COPY --from=build /app/next.config.ts ./next.config.ts
VOLUME /app/data
EXPOSE 3000
CMD ["node", "scripts/entrypoint.mjs"]
