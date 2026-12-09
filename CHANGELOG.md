# Changelog

Все заметные изменения проекта. Формат — [Keep a Changelog](https://keepachangelog.com/),
версии — [Semantic Versioning](https://semver.org/).

## [0.1.0] — 2026-12-09

### Added

- Фундамент: Next.js 16, Drizzle + SQLite, better-auth, security-либы (AES-256-GCM, SSRF-guard, HTTP-обёртка).
- Аутентификация: вход/регистрация, инвайты, OIDC; первый зарегистрированный пользователь — администратор.
- Панель: страницы (CRUD, slug, сортировка) и шаблоны страниц.
- Конструктор страниц на gridstack: drag & drop, resize, адаптивные брейкпоинты (1/6/12).
- Виджеты: link, note, clock, iframe, status, api, infra.
- Подключения с шифроваными секретами; инфра-провайдеры (Home Assistant, Proxmox, OpenWrt) и пакеты интеграций (finapp, familee).
- Серверный прокси с защитой от SSRF.
- Админка: приглашения и режим регистрации; профиль, поиск, уведомления.
- Локализация RU/EN (`messages/*.json`); дизайн-система на daisyUI (тёплая палитра, Inter + Literata).
- Запуск «из коробки»: авто-генерация секретов, необязательный `.env`, настраиваемый `HOST_PORT`.
