# HomeHub

Лёгкая мультипользовательская self-hosted панель для домашней инфраструктуры
с конструктором страниц, провайдерами инфраструктуры (Home Assistant, Proxmox,
OpenWrt, Docker) и пакетами интеграций (finapp, familee).

Статус: **MVP** — базовая функциональность готова (панель, конструктор страниц,
виджеты, подключения, инвайты).

## Возможности

- Панель изначально пустая — пользователь собирает её сам.
- У каждого пользователя свои страницы, виджеты, подключения и секреты.
- Вход, OIDC (Authentik/Keycloak/Authelia) и приглашения; при первом запуске
  администратор создаётся на `/setup`, остальные присоединяются по ссылке-приглашению.
- Первый пользователь становится администратором.
- Конструктор страниц на gridstack.js: drag & drop, resize, адаптивные
  брейкпоинты (1/6/12 колонок); страницы видны в шапке и переключаются в один клик.
- Виджеты: link, note, clock, status (проверки · сервис · ответ), container (Docker),
  system (ЦП/ОЗУ/диски/нагрузка/аптайм хоста), familee (дни рождения), homeassistant (устройства),
  weather (Open-Meteo или Home Assistant), finapp (финансы).
- Виджет «Система» читает метрики хоста; в compose корень хоста проброшен
  только для чтения (`/:/host:ro`), поэтому видны все диски, а не только
  корневой. Какие показатели выводить — выбирается в настройках виджета.
- Библиотека иконок: загрузите иконку один раз и переиспользуйте где угодно
  (виджеты, страницы, подключения); используемые помечаются и не удаляются.
- Инфра-провайдеры (Home Assistant, Proxmox, OpenWrt) и пакеты интеграций
  (finapp, familee) по единому контракту; тип авторизации задаёт провайдер.
- Подключения с шифрованными секретами (AES-256-GCM) и серверный прокси
  с защитой от SSRF.
- Профиль, поиск (Ctrl/Cmd+K), уведомления; админка с приглашениями и настройками.
- Локализация RU/EN.

## Стек

Next.js 16 (App Router) · React 19 · TypeScript 5 · Drizzle ORM + SQLite
(better-sqlite3) · better-auth · Tailwind CSS 4 + daisyUI · gridstack.js ·
next-themes · zod · Vitest · Biome.

Node.js: **26 LTS** в контейнере (`node:26-alpine`). На хостах разработки/сборки
сейчас Node 24 (нужен другому проекту) — `engines` допускает `>=24`.
TypeScript 7 пока не используется: eslint-config-next требует `typescript <6.1.0`.

## Быстрый старт

```bash
git clone <repo> && cd homehub
docker compose up -d --build
```

Откройте `http://localhost:3000` (или адрес хоста) и создайте первого
администратора на `/setup` — **первый пользователь автоматически становится
администратором**. Дальше он создаёт ссылки-приглашения для остальных
(Настройки) и подключает сервисы (`/connections`).

Секреты (`AUTH_SECRET`, `APP_ENCRYPTION_KEY`) необязательны: если не заданы,
контейнер генерирует их при первом запуске и сохраняет в `./data` (переживают
перезапуск). Файл `.env` необязателен; при необходимости скопируйте
`.env.example` → `.env` и настройте `BASE_URL`, `HOST_PORT`,
OIDC и SSRF-allowlist.

> `BASE_URL` должен совпадать с адресом, по которому открывают панель:
> better-auth сверяет origin запросов.

## Образы

Релизы публикуются в GitHub Container Registry для **linux/amd64 и linux/arm64**
— один и тот же тег ставится и на сервер, и на Raspberry Pi:

```bash
docker pull ghcr.io/john710/homehub:latest
```

Тег версии (`vX.Y.Z`, совпадающий с `package.json`) собирает и публикует
`X.Y.Z`, `X.Y` и `latest` (см. `.github/workflows/docker.yml`). Каждая
архитектура собирается на раннере этой архитектуры, затем дайджесты
объединяются в один манифест. Локально собрать обе архитектуры:

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t homehub:test .
```

## Другие хосты (агент)

Виджет «Система» умеет показывать другую машину (Raspberry Pi, NAS, второй
сервер) через небольшой агент. Агент — **отдельный проект** (свой репозиторий,
`homehub-agent`); соберите его образ и запустите на том хосте:

```bash
docker build -t ghcr.io/john710/homehub-agent:latest .
```

Затем на хосте (см. `docker-compose.yml` проекта агента):

```bash
AGENT_TOKEN="<длинная случайная строка>" docker compose up -d
```

Агент отдаёт `GET /metrics` (метрики хоста в том же формате, что локальный
читатель) и `GET /health`, а остальные пути проксирует в Docker API (только
чтение; start/stop/restart контейнеров — лишь при `AGENT_ALLOW_ACTIONS=1`).
В HomeHub → «Подключения» добавьте провайдера «HomeHub агент» с адресом агента
и токеном, выберите тип машины (при желании загрузите свою иконку), затем
выберите этот хост в виджете «Система». Виджет «Контейнеры» принимает то же
подключение.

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
messages/        ru.json, en.json — переводы
src/
  app/           (auth) вход, setup, инвайт, (app) панель, api/*
  components/    layout/, providers/, profile/, auth/, pages/, connections/, grid/
  db/            index.ts, schema/ (auth, pages, connections, invites, settings)
  i18n/          локализация
  lib/           auth, crypto, ssrf, http, env, widgets, connections, infra, session, utils
  widgets/       link, note, clock, status, api, infra, container
drizzle/         SQL-миграции
scripts/         entrypoint.mjs, migrate.mjs
```

## Лицензия

MIT.
