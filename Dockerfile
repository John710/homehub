FROM node:26-alpine AS deps
WORKDIR /app
# better-sqlite3 — нативный модуль: на случай отсутствия prebuild для node:26-alpine
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm ci

FROM node:26-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Next.js читает env при сборке route handlers. Значение нужно только для
# сборки и в runtime-образ не попадает: стадия run переменные не наследует,
# там AUTH_SECRET приходит из .env.
ENV AUTH_SECRET=build-only-placeholder-not-a-real-secret
RUN npm run build

FROM node:26-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app ./
RUN npm prune --omit=dev
VOLUME /app/data
EXPOSE 3000
CMD ["sh", "-c", "node scripts/migrate.mjs && npm start"]
