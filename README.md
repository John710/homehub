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
  (1/6/12 columns); the pages sit in the top bar and switch in one click.
- Widgets: link, note, clock, status (checks · service · response), container (Docker),
  system (host CPU/RAM/disks/load/uptime), familee (birthdays), homeassistant (devices),
  weather (Open-Meteo or Home Assistant), finapp (finances).
- The “System” widget reads host metrics; the compose file mounts the host root
  read-only (`/:/host:ro`) so it lists every disk, not only the root one. Which
  metrics to show is chosen per widget.
- An icon library: upload an icon once and reuse it anywhere (widgets, pages,
  connections); used icons are marked and cannot be deleted.
- Infrastructure providers (Home Assistant, Proxmox, OpenWrt) and integration
  packs (finapp, familee) on a single contract; the provider defines the
  authorization type.
- Connections with encrypted secrets (AES-256-GCM) and a server-side proxy
  guarded against SSRF.
- Profile, search (Ctrl/Cmd+K), notifications; admin area with invites and
  settings.
- RU/EN localization: every user-facing string, from widget labels to proxy
  error messages, comes from `messages/*.json`.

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

## Images

Releases are published to the GitHub Container Registry for **linux/amd64 and
linux/arm64** — the same tag installs on a server and on a Raspberry Pi:

```bash
docker pull ghcr.io/john710/homehub:latest
```

A version tag (`vX.Y.Z`, matching `package.json`) builds and publishes `X.Y.Z`,
`X.Y` and `latest` (see `.github/workflows/docker.yml`). Each architecture is
built on a runner of that architecture; the digests are joined into one manifest
list. To build both architectures locally:

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t homehub:test .
```

The footer carries the version beside the GitHub mark, and it tells you when a
newer release exists. `GET /api/version` asks GitHub at most once every six hours
(a failed check is retried after ten minutes), so a page never waits on the
network; a panel with no way out simply shows its version.

## Remote hosts (agent)

The “System” widget can show another machine (a Raspberry Pi, a NAS, a second
server) through a small agent. The agent is a **separate project** (its own
repository, `homehub-agent`); build its image and run it on that host:

```bash
docker build -t ghcr.io/john710/homehub-agent:latest .
```

Then on the host (see the agent project's `docker-compose.yml`):

```bash
AGENT_TOKEN="<long random string>" docker compose up -d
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
drizzle/         SQL migrations
scripts/         entrypoint.mjs, migrate.mjs
```

## License

MIT.
