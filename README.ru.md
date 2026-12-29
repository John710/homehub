<p align="center">
  <img src="public/icons/homehub.svg" alt="HomeHub" width="96">
</p>

<h1 align="center">HomeHub</h1>

На телефоне в разделе **Все панели** можно закрепить до трёх панелей внизу экрана.
Выбор сохраняется в текущем браузере отдельно для каждого аккаунта.

<p align="center">Панель для домашних сервисов на своём сервере.</p>

<p align="center">
  <a href="https://github.com/John710/homehub/pkgs/container/homehub"><img alt="Docker Image" src="https://ghcr-badge.egpl.dev/john710/homehub/size?color=%2344cc11&amp;tag=latest&amp;label=image+size"></a>
  <a href="https://github.com/John710/homehub/releases"><img alt="GitHub release" src="https://img.shields.io/github/v/release/John710/homehub?color=%2344cc11"></a>
  <a href="https://github.com/John710/homehub/actions"><img alt="GitHub Actions" src="https://img.shields.io/github/actions/workflow/status/John710/homehub/docker.yml?label=build"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

<p align="center">
  <a href="#быстрый-старт">Быстрый старт</a>
  · <a href="docs/guide.ru.md">Руководство</a>
  · <a href="https://github.com/John710/homehub/releases">Релизы</a>
  · <a href="https://github.com/John710/homehub/issues">Ошибки и предложения</a>
  · <a href="README.md">English</a>
</p>

![Панель HomeHub с метриками локального и удалённого хостов](docs/images/dashboard.png)

<details>
<summary>Ещё скриншоты</summary>

![Выбор виджета в конструкторе страниц HomeHub](docs/images/builder.png)

</details>

## Возможности

- Собирайте личную панель из страниц и виджетов.
- Подключайте Docker, Proxmox, AdGuard Home, CrowdSec и другие сервисы.
- Выводите заметки Anchor, результаты Speedtest, сводки FinApp и дни рождения Familee.
- Отслеживайте HTTP-сервисы, их доступность и время ответа. Получайте уведомления о сбоях.

## Связанные проекты

- [HomeBro](https://github.com/John710/homebro) — агент для мониторинга удалённых Linux-хостов и Docker.
- [FinApp](https://github.com/John710/finapp) — учёт финансов, бюджеты и цели. В HomeHub есть виджеты финансовых сводок и добавления операций.
- [FitApp](https://github.com/John710/fitapp) — дневник здоровья. Подключите аккаунт ключом API, чтобы видеть калории, воду, вес и тренировки за сегодня.
- [Familee](https://github.com/John710/familee) — семейное древо и архив. В HomeHub есть виджет дней рождения.

## Быстрый старт

Понадобятся Docker и Docker Compose.

```bash
git clone https://github.com/John710/homehub.git
cd homehub
cp .env.example .env
```

Укажите в `BASE_URL` файла `.env` точный адрес, по которому будете открывать приложение. По умолчанию используется SQLite.

```bash
docker compose up -d
```

Откройте `http://localhost:3000/setup` и создайте администратора. Если вы меняли адрес или порт, используйте свои значения.

### Вход через OpenID Connect

Укажите `OIDC_ISSUER`, `OIDC_CLIENT_ID` и `OIDC_CLIENT_SECRET`, чтобы провайдер
появился на странице входа. Зарегистрируйте у провайдера публичный адрес приложения
с путём `/api/auth/callback/oidc`. Используйте конфиденциальный клиент, поток
Authorization Code и области доступа `openid profile email`. В Docker можно
смонтировать секрет и указать его путь в `OIDC_CLIENT_SECRET_FILE`.

### Почта аккаунта

Чтобы включить подтверждение email и восстановление пароля, задайте
`AUTH_SMTP_URL_FILE` (или `AUTH_SMTP_URL`) и `AUTH_SMTP_FROM`. Поддерживается
SMTP с STARTTLS (`smtp://`) или с TLS при подключении (`smtps://`).
Переменные перечислены в [.env.example](.env.example).

## Документация

- [Руководство](docs/guide.ru.md) — настройка и разработка.
- Примеры настроек — [`.env.example`](.env.example), [`docker-compose.yml`](docker-compose.yml).
- [Список изменений](CHANGELOG.md) · [Образы](https://github.com/John710/homehub/pkgs/container/homehub).
- [Лицензия MIT](LICENSE).
