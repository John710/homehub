# HomeHub

Лёгкая мультипользовательская self-hosted панель для домашней инфраструктуры
с конструктором страниц, провайдерами инфраструктуры (Home Assistant, Proxmox,
OpenWrt, Docker) и пакетами интеграций (finapp, familee).

Статус: **ранняя разработка** (MVP, Этап 1 по плану).

## Возможности (цель)

- Панель изначально пустая — пользователь собирает её сам.
- У каждого пользователя свои страницы, виджеты, подключения и секреты.
- Регистрация логин/пароль, OIDC (Authentik/Keycloak/Authelia), инвайты.
- Конструктор страниц на gridstack.js (drag & drop, адаптивные брейкпоинты).
- Виджеты: link, note, clock, iframe, status, api.
- Расширяемые infra-провайдеры и шаблоны страниц по единому контракту.
- Один контейнер, SQLite по умолчанию, секреты шифруются (AES-256-GCM),
  защита от SSRF.

## Стек

Next.js 16 (App Router) · React 19 · TypeScript 5 · Drizzle ORM + SQLite
(better-sqlite3) · better-auth · Tailwind CSS 4 · gridstack.js · zod ·
Vitest · Biome.

Node.js: **26 LTS** в контейнере (`node:26-alpine`). На хостах разработки/сборки
сейчас Node 24 (нужен другому проекту) — `engines` допускает `>=24`.
TypeScript 7 пока не используется: eslint-config-next требует `typescript <6.1.0`.

## Разработка

Код пишется локально, установка и запуск — **на сервере** (`docker`,
`/home/john710/server/pack/homehub/`).

```bash
# на сервере:
git clone <repo> /home/john710/server/pack/homehub
cd /home/john710/server/pack/homehub
npm ci
cp .env.example .env        # заполнить AUTH_SECRET, APP_ENCRYPTION_KEY
docker compose up -d
```

Локально: только редактор кода и git. Никаких `npm install`/`npm run` на
рабочей машине.

## Структура

```
src/
  app/          (auth), (app), api/auth, api/proxy
  components/   grid
  lib/          auth, crypto, ssrf, http, env, i18n
  db/           schema, index
  widgets/      link, note, clock, iframe, status, api, infra/*
integrations/   пакеты (familee, finapp) и infra-манифесты
drizzle/        SQL-миграции
scripts/        migrate.mjs (runtime-мигратор)
```

## Лицензия

MIT.
