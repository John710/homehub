<div align="center">
<p align="center">
  <img src="public/icons/homehub.svg" width="180" alt="HomeHub">
</p>

<h1 align="center">HomeHub</h1>

**Самостоятельная домашняя панель: страницы из виджетов, подключения к вашим домашним сервисам и серверный прокси.**

[![Docker Image](https://ghcr-badge.egpl.dev/john710/homehub/size?color=%2344cc11&tag=latest&label=image+size)](https://github.com/John710/homehub/pkgs/container/homehub)
[![GitHub release](https://img.shields.io/github/v/release/John710/homehub?color=%2344cc11)](https://github.com/John710/homehub/releases)
[![GitHub Actions](https://img.shields.io/github/actions/workflow/status/John710/homehub/docker.yml?label=build)](https://github.com/John710/homehub/actions)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[🇬🇧 English version](/README.md)

</div>
---

## Скриншоты

<table>
  <tr>
    <td><img src="docs/images/dashboard.png" alt="Панель" width="300"></td>
    <td><img src="docs/images/builder.png" alt="Конструктор страниц" width="300"></td>
  </tr>
</table>

---

## Возможности

- Панель изначально пустая — пользователь собирает её сам.
- У каждого пользователя свои страницы, виджеты, подключения и секреты.
- Вход, OIDC (Authentik/Keycloak/Authelia) и приглашения; при первом запуске
  администратор создаётся на `/setup`, остальные присоединяются по ссылке-приглашению.
- Первый пользователь становится администратором.
- Конструктор страниц на gridstack.js: drag & drop, resize, брейкпоинты (1/6/12); страницы переключаются из шапки.
- Виджеты: link, note, clock, status (проверки · сервис · ответ), container (Docker),
  system (ЦП/ОЗУ/диски/нагрузка/аптайм хоста), familee (дни рождения), homeassistant (управление
  устройством, датчик, список или плитки устройств, снимок камеры),
  weather (Open-Meteo или Home Assistant), finapp (финансы: баланс, месяц, категории, бюджеты,
  долги, ближайшие платежи — одним виджетом и каждый блок отдельным), proxmox (обзор кластера,
  карточки узла и гостя с действиями питания, хранилища, задачи, бэкапы, информация кластера,
  графики RRD, репликация, HA, сеть узла),
  openwrt (роутер и устройства сети), forkop (селектор sing-box: текущий протокол, задержки,
  переключение), 3x-ui (состояние панели, inbound, графики трафика и соединений), immich (одно
  меняющееся фото из альбома или человека).
- Виджет «Система» читает метрики хоста (compose монтирует корень хоста только для чтения — видны все диски); показатели выбираются в настройках виджета.
- Библиотека иконок: загрузите иконку один раз и переиспользуйте где угодно
  (виджеты, страницы, подключения); используемые помечаются и не удаляются.
- Инфра-провайдеры (Home Assistant, Proxmox, OpenWrt) и пакеты интеграций (finapp, familee) по единому контракту.
- Подключения с шифрованными секретами (AES-256-GCM) и серверный прокси
  с защитой от SSRF.
- Профиль, поиск (Ctrl/Cmd+K); админка с приглашениями и настройками.
- Уведомления: колокольчик, браузерный push и shoutrrr от фоновых сторожей — новые образы и
  остановленные контейнеры, проверки статуса (down/восстановление/медленность), истекающие
  сертификаты, молчащий или забитый хост, датчики Home Assistant (недоступность, батарея,
  протечка/газ/дым, кто пришёл домой), бюджеты/счета/долги FinApp, дни рождения Familee,
  события безопасности аккаунта (новый вход, новый пользователь, смена пароля или 2FA), узлы
  и гости Proxmox, новые устройства в сети OpenWrt и новый релиз HomeHub. Каждый источник
  отключается отдельным переключателем в профиле.
- Локализация RU/EN: все пользовательские строки — от подписей виджетов до
  сообщений прокси — берутся из `messages/*.json`.

## Стек

Next.js 16 (App Router) · React 19 · TypeScript · Drizzle ORM + SQLite
(better-sqlite3) / PostgreSQL / MySQL · better-auth · Tailwind CSS 4 + daisyUI ·
gridstack.js · next-themes · zod · Biome.

Node.js: **26 LTS** в контейнере (`node:26-alpine`). На хостах разработки/сборки
сейчас Node 24 (нужен другому проекту) — `engines` допускает `>=24`.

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
OIDC и SSRF-allowlist. База данных по умолчанию — SQLite; укажите в
`DATABASE_URL` PostgreSQL или MySQL/MariaDB, чтобы работать на одной из них.

> `BASE_URL` должен совпадать с адресом, по которому открывают панель:
> better-auth сверяет origin запросов.

### Вход через OIDC

Задайте вместе `OIDC_ISSUER`, `OIDC_CLIENT_ID` и `OIDC_CLIENT_SECRET` (все
три или ни одной) — на экранах входа и первичной настройки появится кнопка
провайдера; её подпись задаётся `OIDC_PROVIDER_NAME`. `OIDC_ISSUER` — базовый
URL issuer провайдера: `https://auth.example.com`, а для Keycloak —
`https://auth.example.com/realms/<realm>`; полный discovery URL
(`…/.well-known/openid-configuration`) тоже подойдёт. Зарегистрируйте у
провайдера этот redirect URI: `<BASE_URL>/api/auth/callback/oidc`.
Используйте confidential client с authorization-code grant; HomeHub
запрашивает области `openid profile email`.

Публичной регистрации в HomeHub нет, и OIDC этого не меняет: первый
пользователь — через форму первичной настройки или первый вход через OIDC —
становится администратором, остальные присоединяются по приглашению.
Приглашённый сначала принимает приглашение обычным путём (создаёт аккаунт),
а затем входит через провайдера с тем же адресом почты; если провайдер
помечает этот email подтверждённым (`email_verified`), HomeHub сам свяжет
эти входы. Аккаунт провайдера без приглашённого аккаунта HomeHub получит
отказ. На странице профиля видно, привязан ли вход через провайдера, его
можно привязать или отвязать вручную, а форма пароля у аккаунтов без пароля
скрыта. Парольные аккаунты могут дополнительно включить двухфакторную
аутентификацию TOTP в профиле (с одноразовыми резервными кодами); вход через
провайдера защищается собственным входом провайдера вместо локального
второго фактора.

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

В подвале рядом с иконкой GitHub показана версия, и он сообщает, когда вышла
новая версия. `GET /api/version` спрашивает GitHub не чаще раза в шесть часов
(неудачная проверка повторяется через десять минут), поэтому страница никогда не
ждёт сеть; панель без выхода в интернет просто показывает свою версию.

## Другие хосты (HomeBro)

Виджет «Система» умеет показывать другую машину (Raspberry Pi, NAS, второй
сервер) через HomeBro — небольшой агент. HomeBro — **отдельный проект** (свой
репозиторий, [John710/homebro](https://github.com/John710/homebro)); соберите его образ
и запустите на том хосте:

```bash
docker build -t ghcr.io/john710/homebro:latest .
```

Затем на хосте (см. `docker-compose.yml` проекта агента):

```bash
AGENT_TOKEN="<длинная случайная строка>" docker compose up -d
```

Агент отдаёт `GET /metrics` (метрики хоста в том же формате, что локальный
читатель) и `GET /health`, а остальные пути проксирует в Docker API (только
чтение; start/stop/restart контейнеров — лишь при `AGENT_ALLOW_ACTIONS=1`).
В HomeHub → «Подключения» добавьте провайдера «HomeBro» с адресом агента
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
  db/            index.ts, dialect.ts, schema.ts, schema-{sqlite,pg,mysql}/, helpers.ts
  i18n/          локализация
  lib/           auth, crypto, ssrf, http, env, widgets, connections, infra, session, utils
  widgets/       link, note, clock, status, api, infra, container
drizzle*/        SQL-миграции (sqlite, postgres, mysql)
scripts/         entrypoint.mjs, migrate.mjs, check-messages.mjs, release-notes.mjs
```

## Лицензия

MIT.
