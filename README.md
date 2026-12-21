<div align="center">
<p align="center">
  <img src="public/icons/homehub.svg" width="180" alt="HomeHub">
</p>

<h1 align="center">HomeHub</h1>

**A self-hosted home dashboard: pages you build from widgets, connections to your home services, and a server-side proxy.**

[![Docker Image](https://ghcr-badge.egpl.dev/john710/homehub/size?color=%2344cc11&tag=latest&label=image+size)](https://github.com/John710/homehub/pkgs/container/homehub)
[![GitHub release](https://img.shields.io/github/v/release/John710/homehub?color=%2344cc11)](https://github.com/John710/homehub/releases)
[![GitHub Actions](https://img.shields.io/github/actions/workflow/status/John710/homehub/docker.yml?label=build)](https://github.com/John710/homehub/actions)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[🇷🇺 Русская версия](/README.ru.md)

</div>
---

Stable **0.7.1** improves widget polling, recovery and display.
Existing note and speed widgets need the corresponding service connection selected.
The [changelog](CHANGELOG.md#071---2026-12-21) describes the release and migration changes.

## Screenshots

<table>
  <tr>
    <td><img src="docs/images/dashboard.png" alt="Dashboard" width="300"></td>
    <td><img src="docs/images/builder.png" alt="Page builder" width="300"></td>
  </tr>
</table>

---

## Features

- The dashboard starts empty — the user builds it.
- Anchor notes have an inline rich-text editor with a responsive toolbar, theme-aware highlights,
  serialized autosave and image attachments (up to 10 MiB each, stored in Anchor).
  Failed drafts remain available in the current tab; create fields are locked during submission.
  Every connection type supports a custom icon. CrowdSec lists show 50 addresses per page.
- Each user has their own pages, widgets, connections and secrets.
- Sign-in, OIDC (Authentik/Keycloak/Authelia) and invitations; a fresh install is
  set up at `/setup`, everybody else joins through an invite link.
- The first user becomes the administrator.
- Page builder on gridstack.js: drag & drop, resize, responsive breakpoints (1/6/12); pages switch from the top bar.
- Widgets share concurrent reads of the same endpoint and pause periodic polling in background tabs. A failed refresh can leave the last successful data visible with an update warning.
- Widgets: link, Anchor notes (create, or edit and finish with floating controls and a fixed formatting toolbar),
  clock, status (checks · service · response), container (Docker),
  system (host CPU/RAM/disks/load/uptime), familee (birthdays), homeassistant (control a device,
  a sensor, a list or tiles of devices, a camera snapshot),
  weather (Open-Meteo or Home Assistant), finapp (finances: balance, month, categories, budgets,
  debts, upcoming payments — combined, and each block as its own widget), proxmox (cluster
  overview with node status and guest CPU and memory bars, node and guest cards with power actions,
  storages, tasks, backups, cluster info, RRD charts, replication, HA, node network),
  openwrt (router and LAN devices), forkop (sing-box selector: current protocol,
  delays, switching), 3x-ui (panel snapshot, inbounds, traffic and connection charts), traefik
  (routers and services), crowdsec (current decisions), databasus and zerobyte (backups),
  speedtest (a Speedtest Tracker connection: latest measurements, history chart and
  manual runs, with the measurement server shown on hover), adguard (DNS filtering status, stats and the recent query log),
  immich
  (one rotating photo from an album or a person).
- The “System” widget reads host metrics (the compose mounts the host root read-only so every disk is listed); metrics are chosen per widget.
- Speed measurements come from a Speedtest Tracker connection (the tracker runs the
  Ookla tests on its own schedule; HomeHub reads them back over its API and can queue a
  manual run). The widget shows the latest result, a shared history chart and averages.
- An icon library: upload an icon once and reuse it anywhere (widgets, pages,
  connections); used icons are marked and cannot be deleted.
- Infrastructure providers (Home Assistant, Proxmox, OpenWrt) and integration packs (finapp, familee) on a single contract.
- Connections with encrypted secrets (AES-256-GCM) and a server-side proxy
  guarded against SSRF.
- Profile, search (Ctrl/Cmd+K); admin area with invites and settings.
- Notifications: a header bell, browser push and shoutrrr, raised by background watchers —
  new container images and stopped containers, status checks going down/recovering/slowing,
  expiring certificates, a silent or full host, Home Assistant sensors (unavailable, low
  battery, leak/gas/smoke, who came home), FinApp budgets/accounts/debts, Familee birthdays,
  account-security events (new sign-in, new user, password or 2FA change), Proxmox nodes and
  guests, new devices on the OpenWrt LAN, and a new HomeHub release. Every source can be
  muted separately in the profile.
- RU/EN localization: every user-facing string, from widget labels to proxy
  error messages, comes from `messages/*.json`.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Drizzle ORM + SQLite
(better-sqlite3) / PostgreSQL / MySQL · better-auth · Tailwind CSS 4 + daisyUI ·
gridstack.js · next-themes · zod · Biome.

Node.js: **26 LTS** in the container (`node:26-alpine`). Dev/build hosts are on
Node 24 for now (needed by another project) — `engines` allows `>=24`.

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
`BASE_URL`, `HOST_PORT`, OIDC and the SSRF allowlist. The database is SQLite by
default; point `DATABASE_URL` at PostgreSQL or MySQL/MariaDB to run on either instead.

> `BASE_URL` must match the address the dashboard is opened at: better-auth
> checks the request origin.

### Sign-in with OIDC

Set `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` together (all
three, or none) and a provider button appears on the sign-in and first-run
screens; `OIDC_PROVIDER_NAME` sets its label. `OIDC_ISSUER` is the provider's
base issuer URL — `https://auth.example.com`, or for Keycloak
`https://auth.example.com/realms/<realm>`; a full discovery URL
(`…/.well-known/openid-configuration`) works too. Register this redirect URI
at the provider: `<BASE_URL>/api/auth/callback/oidc`. Use a confidential
client with the authorization-code grant; HomeHub requests the scopes
`openid profile email`.

HomeHub has no public registration, and OIDC does not change that: the first
user — through the setup form or the first OIDC sign-in — becomes the
administrator, and everybody else joins by invitation. An invited user
accepts the invite as usual (creating the account), then signs in with the
provider using the same email address; when the provider marks that email
verified (`email_verified`), HomeHub links the sign-ins automatically. An
identity-provider account without an invited HomeHub account is turned away.

Invitation creation uses the suite's shared 120-second lease. Failed user or credential creation
can be retried; an old request that loses its lease cannot retain a new account. Cleanup deletes
only its own fresh account with no credential, session or domain references. Once credentials
exist, later session failures keep the invitation consumed.

The profile page shows whether the provider sign-in is linked and can link or
unlink it manually, and it hides the password form for provider-only accounts.
Password accounts can additionally enable TOTP two-factor authentication in
the profile (with one-time backup codes); provider sign-in is protected by
the provider's own login instead of the local second factor.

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

## Remote hosts (HomeBro)

The “System” widget can show another machine (a Raspberry Pi, a NAS, a second
server) through HomeBro, a small agent. HomeBro is a **separate project** (its own
repository, [John710/homebro](https://github.com/John710/homebro)); build its image and
run it on that host:

```bash
docker build -t ghcr.io/john710/homebro:latest .
```

Then on the host (see the agent project's `docker-compose.yml`):

```bash
AGENT_TOKEN="<long random string>" docker compose up -d
```

The agent answers `GET /metrics` (host metrics, the same shape the local reader
produces) and `GET /health`, and forwards every other path to the Docker API
(read-only; container start/stop/restart only with `AGENT_ALLOW_ACTIONS=1`).
In HomeHub → Connections add the “HomeBro” provider with the agent URL and
the token, pick the machine type (and, if you like, upload your own icon), then
choose that host in the “System” widget. The “Containers” widget accepts the same
connection.

Uploaded images and avatars use the persistent data directory: next to the SQLite file,
or `./data` for PostgreSQL/MySQL. `DATA_DIR` overrides it for every dialect.
Outbound redirects to another origin discard caller headers; redirects that retain a request
body across origins are refused. Certificate probes connect to a validated IP and cache each host and port separately.

Session authentication checks the database on every request, so revoked sessions stop working
immediately. The profile lists only unexpired sessions. Familee birthday reminders are delivered
once for tomorrow and once on the birthday; repeated polls do not repeat either reminder.

## Development

API mutations check browser origins against `BASE_URL` and `TRUSTED_ORIGINS`; non-browser clients
without Origin/Fetch Metadata remain supported. Connection base URLs are limited to 191 characters
on all database dialects. Widgets may reference only their owner's connections, and background
Docker jobs repeat that ownership check. Camera and Immich previews accept verified raster images.

Initial setup uses a database lease and a unique bootstrap-account marker. Unread notification
deduplication is enforced by a unique database key; reading a notification releases its key.
Short metric/image writes use database leases across processes, and concurrent page creation retries
slug conflicts. Large boards save their layout in batches of 200 widgets; the start slug `home`
is reserved even before the first dashboard visit.

Notification delivery uses the same destination policy as widget requests, including saved push
endpoints. The bundled Shoutrrr sender uses a local authenticated gateway that resolves and pins
allowed destination IPs for HTTP and SMTP connections. Notification targets can be separated by
newlines; commas inside Telegram chat lists are preserved. Changing accounts or VAPID keys reconciles
this browser's push subscription. Signing out unsubscribes this browser.

MySQL startup repairs incompatible historical bootstrap statements without rewriting published
migrations. New migrations add real cascading foreign keys (removing orphaned dependent rows) and
64-bit memory counters. Back up the database before upgrading. An optional integration check is
available as `TEST_MYSQL_URL=mysql://... node scripts/test-mysql-migrations.mjs`; it requires an empty,
disposable database and refuses to run against existing tables.

The Docker build caches dependency downloads and stages the runtime drivers before compiling the
application. Its pinned Go sender is compiled in a separate stage; build tools stay outside the
runtime image. Compose forwards shutdown signals through an init process and allows 30 seconds to
stop. The server deployment continues to use the common server Compose.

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
  db/            index.ts, dialect.ts, schema.ts, schema-{sqlite,pg,mysql}/, helpers.ts
  i18n/          localization
  lib/           auth, crypto, ssrf, http, env, widgets, connections, infra, session, utils
  widgets/       link, note, clock, status, api, infra, container
drizzle*/        SQL migrations (sqlite, postgres, mysql)
scripts/         entrypoint.mjs, migrate.mjs, check-messages.mjs, release-notes.mjs
```

## License

MIT.

## Development conventions

Environment numbers are whole decimal integers: blank values use their documented defaults, and invalid, zero, negative or out-of-range values are refused without logging them. The container validates and normalizes its internal `PORT` (1–65535) before generating secrets, migrating or starting the server. Optional OIDC settings are trimmed; issuer/client ID/client secret must be supplied together, with an HTTP(S) issuer. Signing and encryption secret bytes are not normalized. Web responses use the shared nosniff/frame/referrer/permissions baseline; domain CSP and route exceptions remain explicit.

CrowdSec geodata is optional and is not included in the image. Register with [IPinfo](https://ipinfo.io), open [Downloads](https://ipinfo.io/dashboard/downloads), choose **IPinfo Lite** and download `ipinfo_lite.mmdb`. Upload it when creating or editing the CrowdSec connection (up to 64 MiB). Each connection keeps its own file under the persistent data directory; it survives updates and is removed with the connection. Replace or remove it from the same form. No IPinfo token is stored. Without a readable file, decisions and unban actions still work without geodata. IP data by IPinfo.

Dropdowns inherit their overlay keyboard scope: Escape closes an open menu before its dialog or palette, while a newly opened modal keeps priority over background menus.

Modal dialogs, tooltips, dropdown keyboard handling and confirmation queues use the same suite core. Dialogs keep focus and page scroll locked across nested windows; confirmations are answered in order and pending requests resolve as cancelled on teardown.

Conditional database state transitions use affected-row counts; ordinary row readbacks retain their ownership predicates. MySQL row readback is not an atomic `RETURNING` operation.

Forwarded client addresses are used only with explicit `TRUSTED_PROXIES` IPs/CIDRs. Keep the origin accessible only through those proxies, which must overwrite or append the real sender to `X-Forwarded-For`; an arbitrary leftmost address is never trusted. Empty configuration ignores forwarded IPs.

The suite uses the same `.gitattributes`: text files use LF on every platform, while binary assets remain byte-for-byte unchanged.

CPU sampling follows the same contract in HomeHub and HomeBro: the first read, a reset or a sample older than 60 seconds uses a 150 ms window; recent samples use their counter delta. Concurrent callers share one measurement.

Widget editor serialization lives in a DOM-independent module; opening and saving preserves service references, host selections and per-row options. Home Assistant fields have a dedicated shared section for all five widget arrangements.

Account-security notification watchers are isolated from infrastructure polling; their watermark regressions exercise the normal module API.

### Stored-secret format and optional migration

New connection and notification secrets use the shared authenticated `suite-secret:v1:` envelope (AES-256-GCM, 12-byte random IV, full 16-byte tag, version prefix authenticated as additional data). Existing secret formats remain readable; encryption keys and their encodings stay unchanged. FinApp also keeps reading legacy plaintext settings. Unknown or damaged versioned envelopes never fall back to plaintext.

Rewriting existing secrets is optional and never runs at startup. In a maintenance window, stop application writers and back up the database **and its existing encryption key**, then run from the application directory with the same database configuration and data volume:

```sh
node scripts/migrate-secrets.mjs
node scripts/migrate-secrets.mjs --apply --backup-confirmed
node scripts/migrate-secrets.mjs
```

The first command is read-only and reports counts. The apply command requires explicit backup acknowledgement, authenticates every stored ciphertext and checks column capacity before writing, then uses one transaction with row locks and exact compare-and-swap updates. MySQL tables must use InnoDB. Missing SQLite files are never created. Invalid secrets, a wrong key, oversized legacy plaintext or concurrent changes abort the migration; fix the cause and repeat dry-run. A connection error during commit can leave its outcome unknown, so always check dry-run before retrying. Already migrated values and null fields remain unchanged.

Use the current encryption environment variable exactly as configured; if absent or blank, the CLI reads the existing `.encryption-key` from the same data directory as the entrypoint. It never generates or rotates keys. Do not pass keys as command-line arguments. Output includes counts and generic errors, never stored values, credentials or database URLs.

Older application versions cannot read new envelopes, including secrets written normally after this update. Rolling back requires restoring the matching pre-upgrade database/key backup together with the old application. The migration does not modify schema, applied SQL migrations or production data automatically.

### Database contract checks

Database leases, write orchestration, bounded state keys and SQL error classification use the same suite core, with adapters preserving each application's schema, IDs and timestamp encoding. SQLite contracts run in `npm test`. Optional real PostgreSQL/MySQL checks run with an explicit disposable `TEST_DB_URL` whose database name starts with `suite_db_core_`:

```sh
node --import ./tests/resolve.mjs --test scripts/test-db-core.mjs
# After applying the application's migrations to a separate disposable fixture:
TEST_APP=APP node --import ./tests/resolve.mjs --test scripts/test-db-adapter.mjs
```

Set `TEST_APP` to the project name (`homehub`, `familee` or `finapp`); Familee's PostgreSQL contract also sets `TEST_PG_DRIVER=postgres-js`. The core fixture refuses a nonempty database. Never use a production database. MySQL readback preserves the complete ownership condition and is not atomic SQL RETURNING; state claims use affected-row checks instead.

## Shared application controls

The suite header, desktop/mobile navigation, account menu, language and theme controls, help dialog, notification feed, and footer share one implementation across HomeHub, Familee and FinApp. Help lists the implemented Ctrl/Cmd+K, ?, and Escape shortcuts. Notification failures remain visible and can be retried; failed read requests keep unread counts intact. Shared React/DOM contracts cover these controls alongside the modal contracts. The brand line allows room for descenders, and hover tooltips are shown after their viewport position is calculated.

Service and dashboard integration regressions run as named Node tests on disposable databases, with scenario-local rollback. Service widgets use real React lifecycle tests; historical probe/stdout wrappers are removed. Infrastructure, account-security and linked-app notification watchers are composed as domain sections with one scheduling context.

## Keeping suite copies in sync

`node scripts/check-suite.mjs` verifies the shared sources in this checkout against
`scripts/suite-files.json`. It normalizes CRLF only; source formatting differences
fail the check. The manifest also records the CPU sampler region embedded in
HomeBro, so the agent keeps one runtime file without losing the shared contract.

For a cross-repository check, pass `--peer familee=../familee`,
`--peer finapp=../finapp` and `--peer homebro=../homebro` (use the actual checkout
paths). After deliberately updating a shared implementation in every project, add
`--refresh` to that command. Refresh requires all four checkouts and refuses
different copies before writing any manifest. Commit the same manifest and copied
sources in each affected repository. The checker never downloads or executes peer code.

Unit test workers refuse an inherited `DATABASE_URL` or `DATABASE_URL_FILE`; unset
both before `npm test`. The shared preload creates a separate temporary SQLite
database, data directory and media directory per worker, replaces application
settings with project dummy defaults, and removes its owned directory on exit.
`tests/resolve.mjs` contains only module resolution; separate PostgreSQL/MySQL
contracts should import it with an explicitly prepared disposable database. Do not
run unit tests with `--test-isolation=none`. Child application probes keep their
explicit environment instead of being silently reconfigured by the preload.

### Container identity, file secrets and verification

Web images run as `node` (UID/GID 1000); HomeBro retains its unprivileged `agent` user and single-file runtime. Application ports, migration paths, Familee media and notification binaries remain application-specific. Web images use the same staged dependency closure, native SQLite pruning, init process and healthcheck pattern. Runtime images contain neither build compilers nor the old curl healthcheck dependency.

Before upgrading an existing root-owned volume, stop writers and back up its database, media and encryption/signing key files. Inspect the intended data directory and prepare ownership for the runtime UID/GID, or explicitly select a compatible container user. Prepare only the application's data/media/cache directories; never recursively change ownership of the mounted host root. Existing unreadable keys or unwritable databases stop startup; the image never repairs ownership or replaces existing secrets automatically. New named volumes inherit the image's prepared data-directory ownership. Custom UIDs also need access to cache/media paths and mounted secret files.

Docker secrets are supported through `DATABASE_URL_FILE`, signing/encryption variable names with `_FILE`, and `OIDC_CLIENT_SECRET_FILE`; FinApp also accepts `COINGECKO_API_KEY_FILE`, HomeBro `AGENT_TOKEN_FILE`. Configure only variables used by that application. File contents lose one trailing line ending; other bytes remain unchanged. A nonempty variable together with its `_FILE` fails startup, as do missing or empty files. Persisted generated-key files keep their previous decoding semantics. Publishing a newly generated key uses an atomic link within the data directory; filesystems without hard-link support should use a pre-created key or a file-backed environment secret. Secret files must be readable by the selected runtime user; contents and file paths are not printed by the loader. The maintenance secret-migration CLI also understands file-backed database URLs and encryption keys.

The shared CI tests code, builds the full runtime image and checks its non-root startup/health, then gates tag publication on real PostgreSQL/MySQL migration and storage contracts and notification Go tests where applicable. Familee keeps its seed/SQL smoke checks. Images publish only for version tags on native amd64/arm64 runners; beta tags are prereleases and do not move stable aliases. Release notes use published ancestor releases rather than timestamps or failed tags. The first release includes the initial commit. Unit discovery includes nested `.test.ts` and `.test.mjs` files across platforms.

Deployment remains an explicit operation. Public examples must use operator-supplied network addresses, resource limits, file-backed secrets and a reverse proxy; no owner's infrastructure belongs in repository files. Existing local Compose files are not changed by this infrastructure refactor.

Linux host metrics use the same reader in HomeHub and HomeBro (embedded in the agent, with no extra runtime file). It prefers mounted host proc files with per-file fallback, caches disk statistics for fifteen seconds, filters/deduplicates mount rows, and treats missing/reset network counters as a fresh baseline. Shared filesystem/clock vectors cover memory, mounts, thermal zones and network rates alongside the CPU contracts.

Clock and weather editor sections share cancellable city search and accessible suggestions. Query, locale, source and selection changes fence stale responses; saved city labels remain visible. Timezone catalogues are loaded only for clock editors, and weather entity requests abort and clear their loading state when the connection changes.

The widget editor uses the shared suite modal frame, focus/escape/scroll behavior and nested close confirmation. Grid drag and resize handles remain hidden while any modal is open.

Whitespace-only file secrets are rejected before fallback generation or startup. SQL fixture child processes inherit OS settings and explicit dummy/fixture values, excluding production secret files, proxies and Node preload flags.

The release checker shares one lookup across simultaneous requests and caches failed lookups for less time than successful ones.

Run the shared catalogue checker with npm run test:i18n. Every catalogue in the root messages directory must contain the same nonempty text keys, including the required Russian and English catalogues.

Profile identity, avatars, linked credentials, sessions and API keys share the suite transport. Optional usernames and saved language preferences can be set without changing existing email sign-in. A personal API key can read the owner's dashboard page list and counts through the versioned API.

Profile and Settings use the suite’s shared account controls. Notification preferences are under Settings. Existing domain management tools remain available.

The web apps use the same theme stylesheet and delivery settings. Push registration is managed separately for each browser, and saved Shoutrrr targets stay on the server.

Browser push and Shoutrrr are managed from the shared notification settings. The server stores private VAPID keys and Shoutrrr targets in the encrypted format and never returns them to the settings page. Tests use the signed-in account and are rate limited.
