# HomeHub

Лёгкая мультипользовательская self-hosted панель для домашней инфраструктуры
с конструктором страниц, провайдерами инфраструктуры (Home Assistant, Proxmox,
OpenWrt, Docker) и пакетами интеграций (finapp, familee).

Статус: **MVP** — базовая функциональность готова (панель, конструктор страниц,
виджеты, подключения, инвайты).

## Возможности

- Панель изначально пустая — пользователь собирает её сам.
- У каждого пользователя свои страницы, виджеты, подключения и секреты.
- Регистрация логин/пароль, OIDC (Authentik/Keycloak/Authelia), инвайты;
  режим регистрации настраивается в админке.
- Первый зарегистрированный пользователь становится администратором.
- Конструктор страниц на gridstack.js: drag & drop, resize, адаптивные
  брейкпоинты (1/6/12 колонок) и шаблоны страниц.
- Виджеты: link, note, clock, iframe, status, api, infra.
- Инфра-провайдеры (Home Assistant, Proxmox, OpenWrt) и пакеты интеграций
  (finapp, familee) по единому контракту; тип авторизации задаёт провайдер.
- Подключения с шифрованными секретами (AES-256-GCM) и серверный прокси
  с защитой от SSRF.
- Админка: приглашения и настройки панели.

## Стек

Next.js 16 (App Router) · React 19 · TypeScript 5 · Drizzle ORM + SQLite
(better-sqlite3) · better-auth · Tailwind CSS 4 · gridstack.js · zod ·
Vitest · Biome.

Node.js: **26 LTS** в контейнере (`node:26-alpine`). На хостах разработки/сборки
сейчас Node 24 (нужен другому проекту) — `engines` допускает `>=24`.
TypeScript 7 пока не используется: eslint-config-next требует `typescript <6.1.0`.

## Быстрый старт

```bash
git clone <repo> && cd homehub
docker compose up -d --build
```

Откройте `http://localhost:3000` (или адрес хоста) и **зарегистрируйтесь** —
**первый пользователь автоматически становится администратором**. Дальше он
создаёт приглашения для остальных (`/admin/invites`) и подключает сервисы
(`/connections`).

Секреты (`AUTH_SECRET`, `APP_ENCRYPTION_KEY`) необязательны: если не заданы,
контейнер генерирует их при первом запуске и сохраняет в `./data` (переживают
перезапуск). Файл `.env` необязателен; при необходимости скопируйте
`.env.example` → `.env` и настройте `BASE_URL`, `REGISTRATION_MODE`, `HOST_PORT`,
OIDC и SSRF-allowlist.

> `BASE_URL` должен совпадать с адресом, по которому открывают панель:
> better-auth сверяет origin запросов.

## Разработка

Код пишется локально, установка и проверки — **на сервере** (`docker`).

```bash
npm ci
npm run check && npm run typecheck && npm run test && npm run build
```

Локально: только редактор кода и git. Никаких `npm install`/`npm run` на
рабочей машине.

## Структура

```
src/
  app/          (auth) вход/регистрация, (app) панель, api/*
  components/   grid, auth, pages, connections, admin
  lib/          auth, crypto, ssrf, http, env, i18n, widgets, connections, infra
  db/           schema, index
  widgets/      link, note, clock, iframe, status, api
drizzle/        SQL-миграции
scripts/        entrypoint.mjs, migrate.mjs
```

## Лицензия

MIT.
