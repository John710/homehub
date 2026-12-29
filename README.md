<p align="center">
  <img src="public/icons/homehub.svg" alt="HomeHub" width="96">
</p>

<h1 align="center">HomeHub</h1>

On phones, open **All panels** to pin up to three panels to the bottom bar.
Pins are saved in the current browser for each account.

<p align="center">A self-hosted dashboard for your home services.</p>

<p align="center">
  <a href="https://github.com/John710/homehub/pkgs/container/homehub"><img alt="Docker Image" src="https://ghcr-badge.egpl.dev/john710/homehub/size?color=%2344cc11&amp;tag=latest&amp;label=image+size"></a>
  <a href="https://github.com/John710/homehub/releases"><img alt="GitHub release" src="https://img.shields.io/github/v/release/John710/homehub?color=%2344cc11"></a>
  <a href="https://github.com/John710/homehub/actions"><img alt="GitHub Actions" src="https://img.shields.io/github/actions/workflow/status/John710/homehub/docker.yml?label=build"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a>
  · <a href="docs/guide.md">Guide</a>
  · <a href="https://github.com/John710/homehub/releases">Releases</a>
  · <a href="https://github.com/John710/homehub/issues">Issues</a>
  · <a href="README.ru.md">Русский</a>
</p>

![HomeHub dashboard with local and remote host metrics](docs/images/dashboard.png)

<details>
<summary>More screenshots</summary>

![Widget picker in the HomeHub page builder](docs/images/builder.png)

</details>

## Features

- Build personal dashboards from pages and widgets.
- Connect Docker, Proxmox, AdGuard Home, CrowdSec and other services.
- Display Anchor notes, Speedtest results, FinApp summaries and Familee birthdays.
- Monitor HTTP services with response history, rolling availability and outage alerts.

## Related projects

- [HomeBro](https://github.com/John710/homebro) — an agent for monitoring remote Linux hosts and Docker.
- [FinApp](https://github.com/John710/finapp) — personal finances, budgets and savings goals. HomeHub has widgets for financial summaries and adding transactions.
- [FitApp](https://github.com/John710/fitapp) — a health diary. Connect your FitApp account with an API key to see today's calories, water, weight and workouts.
- [Familee](https://github.com/John710/familee) — a family tree and archive. HomeHub has a birthday widget.

## Quick start

You need Docker and Docker Compose.

```bash
git clone https://github.com/John710/homehub.git
cd homehub
cp .env.example .env
```

Set `BASE_URL` in `.env` to the exact address you will use in your browser. The default database is SQLite.

```bash
docker compose up -d
```

Open `http://localhost:3000/setup` and create the administrator. Use the actual host and port if you changed them.

### OpenID Connect

Set `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` to show the provider
on the sign-in page. Register the application's public URL followed by
`/api/auth/callback/oidc` as the callback. Use a confidential client with the
authorization-code grant and the `openid profile email` scopes. In Docker,
mount a secret and set `OIDC_CLIENT_SECRET_FILE` as the alternative to
`OIDC_CLIENT_SECRET`.

### Account email

Set `AUTH_SMTP_URL_FILE` (or `AUTH_SMTP_URL`) and `AUTH_SMTP_FROM` to enable email
confirmation and password recovery. Use an SMTP relay with STARTTLS (`smtp://`) or
implicit TLS (`smtps://`). See [.env.example](.env.example) for the variable names.

## Documentation

- [Guide](docs/guide.md) — configuration and development.
- Configuration examples — [`.env.example`](.env.example), [`docker-compose.yml`](docker-compose.yml).
- [Changelog](CHANGELOG.md) · [Container images](https://github.com/John710/homehub/pkgs/container/homehub).
- [MIT license](LICENSE).
