# HomeHub

A lightweight multi-user self-hosted dashboard for a home infrastructure, with a
page builder, infrastructure providers (Home Assistant, Proxmox, OpenWrt,
Docker) and integration packs (finapp, familee).

Status: **MVP** — the core is ready (dashboard, page builder, widgets,
connections, invites).

> Russian version: [README.ru.md](README.ru.md).

## Features

- The dashboard starts empty — the user builds it.
- Each user has their own pages, widgets, connections and secrets.
- Sign-in, OIDC (Authentik/Keycloak/Authelia) and invitations; a fresh install is
  set up at `/setup`, everybody else joins through an invite link.
- The first user becomes the administrator.
- Page builder on gridstack.js: drag & drop, resize, responsive breakpoints
  (1/6/12 columns) and page templates.
- Widgets: link, note, clock, status (uptime), api, infra, container (Docker),
  system (host CPU/RAM/disks/load/uptime), birthdays, familee (integration).
- The “System” widget reads host metrics; the compose file mounts the host root
  read-only (`/:/host:ro`) so it lists every disk, not only the root one. Which
  metrics to show is chosen per widget.
- Infrastructure providers (Home Assistant, Proxmox, OpenWrt) and integration
  packs (finapp, familee) on a single contract; the provider defines the
  authorization type.
- Connections with encrypted secrets (AES-256-GCM) and a server-side proxy
  guarded against SSRF.
- Profile, search (Ctrl/Cmd+K), notifications; admin area with invites and
  settings.
- RU/EN localization.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript 5 · Drizzle ORM + SQLite
(better-sqlite3) · better-auth · Tailwind CSS 4 + daisyUI · gridstack.js ·
next-themes · zod · Vitest · Biome.

Node.js: **26 LTS** in the container (`node:26-alpine`). Dev/build hosts are on
Node 24 for now (needed by another project) — `engines` allows `>=24`.
TypeScript 7 is not used yet: eslint-config-next requires `typescript <6.1.0`.

## Quick start

```bash
git clone <repo> && cd homehub
docker compose up -d --build
```

Open `http://localhost:3000` (or the host address) and create the first
administrator at `/setup` — **the first user becomes the administrator**. After
that they create invite links for others (Settings) and connect services
(`/connections`).

Secrets (`AUTH_SECRET`, `APP_ENCRYPTION_KEY`) are optional: if unset, the
container generates them on first start and keeps them in `./data` (they survive
restarts). `.env` is optional; if needed, copy `.env.example` → `.env` and set
`BASE_URL`, `HOST_PORT`, OIDC and the SSRF allowlist.

> `BASE_URL` must match the address the dashboard is opened at: better-auth
> checks the request origin.

## Remote hosts (agent)

The “System” widget can show another machine (a Raspberry Pi, a NAS, a second
server) through a small agent. Build its image from this repository and run it
on that host:

```bash
docker build -f Dockerfile.agent -t ghcr.io/john710/homehub-agent:latest .
```

Then on the host (see `docker-compose.agent.yml`):

```bash
AGENT_TOKEN="<long random string>" docker compose -f docker-compose.agent.yml up -d
```

The agent answers `GET /metrics` (host metrics, the same shape the local reader
produces) and `GET /health`, and forwards every other path to the Docker API
(read-only; container start/stop/restart only with `AGENT_ALLOW_ACTIONS=1`).
In HomeHub → Connections add the “HomeHub agent” provider with the agent URL and
the token, pick the machine type (and, if you like, upload your own icon), then
choose that host in the “System” widget. The “Containers” widget accepts the same
connection.

## Development

Code is written locally; install and checks run **on the server** (`docker`).

```bash
npm ci
npm run check && npm run typecheck && npm run test && npm run build
```

Locally: code editor and git only.

## Structure

```
messages/        ru.json, en.json — translations
src/
  app/           (auth) sign-in, setup, invite, (app) dashboard, api/*
  components/    layout/, providers/, profile/, auth/, pages/, connections/, grid/
  db/            index.ts, schema/ (auth, pages, connections, invites, settings)
  i18n/          localization
  lib/           auth, crypto, ssrf, http, env, widgets, connections, infra, session, utils
  widgets/       link, note, clock, status, api, infra, container
agent/           server.mjs — the remote-host agent (image Dockerfile.agent)
drizzle/         SQL migrations
scripts/         entrypoint.mjs, migrate.mjs
```

## License

MIT.
