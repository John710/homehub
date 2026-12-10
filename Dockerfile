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

FROM node:26-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
RUN npm prune --omit=dev
VOLUME /app/data
EXPOSE 3000
CMD ["node", "scripts/entrypoint.mjs"]
