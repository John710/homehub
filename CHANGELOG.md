# Changelog

All notable changes to the project. Format — [Keep a Changelog](https://keepachangelog.com/),
versions — [Semantic Versioning](https://semver.org/).

## [Unreleased]

- **Responsive Anchor tools**: wrap controls onto additional rows in narrow widgets,
  use Anchor's original light/dark highlight colors and slanted marker swatches,
  and keep the palette below the full toolbar. Editor and display share the same colors.
- **Corner resize grip**: anchor the diagonal handle to the card corner and override
  GridStack's rotation, which turned the custom diagonal grip into vertical lines.

- **Anchor editor appearance**: match Anchor's compact icon toolbar and grouped controls,
  use a highlight split button, and make the empty-note hint readable in both themes.
- **Speedtest history**: draw smooth curves through measured points without adding
  artificial peaks; hover values still show the original measurements.

- **Anchor integration reliability**: use Anchor-compatible highlights and toolbar actions,
  serialize autosaves, keep failed drafts open, cancel stale reads and lock create fields
  during submission. Forward image attachments to Anchor with bounded uploads and owner checks.
- **Service integration fixes**: guard Anchor, AdGuard and Speedtest mutations against
  untrusted origins, use AdGuard's protection endpoint and surface query-log failures.
  Poll Speedtest once per interval, cancel obsolete requests and report run timeouts.
- **Runtime cleanup**: remove obsolete Markdown/Tiptap dependencies and measurement probes,
  stop retaining built-in speedtest history on config saves, and stage only the active
  SQLite native binary instead of its sources and foreign prebuilds.

- **Visual Markdown notes and lighter dashboards**: replace the textarea-plus-preview
  with one editable Markdown/GFM document and a source toggle in its top-right corner.
  Preserve legacy note text while removing presentation tags outside code; formatting,
  tasks, tables and uploads round-trip through Markdown. Load editors on demand.
  Paginate CrowdSec at 50 addresses, memoize summaries, and pause service polling/countdown
  updates in hidden tabs. All decisions remain available through pages and search.
- **Widget editor and connection icons**: portal the editor outside the grid and hide
  resize handles while it is open; remove the speedtest averages heading and its spacing.
  Support custom icons for every existing and future connection provider, including removal.

- **Speedtest providers and nodes**: choose Cloudflare or LibreSpeed, with automatic
  latency-based selection, a fixed public node, or a custom LibreSpeed PHP backend.
  History retains provider/node metadata and charts compare the same node; manual
  and scheduled transfers share an uplink lease. Invalid requests are rejected before
  measurement, and concurrent history/config changes preserve stored results.
- **Service and note audit fixes**: bind Databasus sessions and CrowdSec JWTs to
  connection credentials/URL, preserve pipes in CrowdSec machine passwords, apply
  configured Traefik authentication and retain provider-qualified resource names.
  Surface Zerobyte API failures and errors alongside stale widget data, cancel obsolete
  widget requests, and check mutation origins. Nested note formatting renders recursively,
  and image uploads preserve text typed while the upload was in progress.

- **Note editor, speedtest and service widgets**: the note editor starts in rendered
  preview with a code/visual toggle, its toolbar sits above the field (the "Текст"
  label is gone) with solid highlight colours (three more added) and image insertion
  by URL or upload; a Speedtest widget measures this server's uplink against
  Cloudflare's edge on demand and keeps the last result; Traefik (routers/services),
  CrowdSec (current decisions), Databasus (databases and logical backups) and
  Zerobyte (repositories and recent backups) join the infra providers with widgets.
  The Proxmox RRD charts also read node memory/disk again (memused/rootused fields).
- **Note typing, speedtest schedule and service-connection fixes**: the note editor
  keeps its input field in the preview mode (typing works again) and the mint
  highlight/text colour is a real mint instead of the theme's grey accent; the
  Speedtest widget gains a measurement interval (15 min–daily) with server-side
  scheduled runs and a stored history charted in the widget; Databasus reads go
  through workspaces (`/workspaces` → `/databases?workspaceId=` →
  `/logical-backups?databaseId=`), Zerobyte uses its official API keys (`zb_…` in the
  `x-api-key` header, with the session-cookie fallback) and reads backup schedules
  (last status/time), and Traefik reads the capitalised `Version` field. The service
  widgets expect the internal service addresses (e.g. `http://traefik:8080`),
  not the external domains behind the proxy auth.
- **Backup cards only, CrowdSec unban, resize grips and editor layout**: the Databasus
  and Zerobyte widgets now show nothing but backup cards (one per backup/schedule,
  deduplicated by id) with a coloured outcome pill (success/failed/running), the time
  and the error text, plus total/successful/failed counters; the Traefik services
  counter reads the upper-case `UP` health values; CrowdSec decisions carry their id
  and gain an unban button (machine-JWT `DELETE /v1/decisions/:id`, enabled by adding
  `|machine:password` to the connection secret); the Speedtest history is charted
  like the System widget's chart cards; widget resize handles are larger, visible in
  edit mode and include the right/bottom edges; the note editor is wider, its toolbar
  breaks into two structured rows and the preview hugs its content.
- **CrowdSec machine fields, one backup card per database, speedtest chart**: the
  CrowdSec connection form gains separate machine login/password fields for the unban
  action (merged into the encrypted secret on save; a rejected machine login now says
  so instead of a generic "unavailable"); the Databasus widget shows only the latest
  backup per database, and the full error text of Databasus/Zerobyte failures appears
  on hovering the status pill instead of a truncated line; the Speedtest widget keeps
  its three value cards and adds one taller shared history chart (green download, blue
  upload, yellow ping).
- **CrowdSec machine login User-Agent**: the LAPI authenticator rejects logins whose
  User-Agent has no `/` (Node's default) with the same "incorrect Username or Password"
  as a bad password, so valid machine credentials were turned away; the client now
  sends a `crowdsec-homehub/1.0` User-Agent on the login and delete calls. The
  connection hint carries the exact `cscli machines add … --auto -f -` command.
- **Speedtest chart hover**: the widget drops the "last measured" line and the chart's
  "History" heading; hovering the shared history chart draws a vertical guide at the
  nearest measurement with point markers and all three values (download, upload, ping).
- **Backup card details parity**: Databasus cards now read like Zerobyte's — "Last run"
  (with the next run inferred from the spacing of the last two backups, since its API
  carries no schedule) and the backup size; Zerobyte cards gained the size of their
  repository's latest snapshot. Both widgets now put the size right in the card title
  (`Name - 2.2 GB`).
- **Proxmox guest name and action buttons, calmer resize handles**: the guest widget
  shows the guest's name next to its id (`CT 104 · Immich`) and its power buttons
  (reboot/shutdown/stop) carry a visible plate instead of appearing only on hover;
  while a widget editor window is open, the grid's resize/drag handles behind it stay
  inert instead of grabbing the cursor through the modal.
- **Test suite tidy-up (no behaviour change)**: the incident grab-bag
  `audit-security.test.ts` is redistributed to its subject files (shoutrrr/state keys
  to notify-rules, MySQL bootstrap repair to migrations, tunnel SSRF to ssrf, redirect
  safety to its own file), the dead `network-database-probe.mjs` is removed, the
  speedtest history test joins the other speedtest tests, widget-config families share
  grouping/connection-caption assertions, and several small suites are table-driven.
- **Taller speedtest chart**: the shared history chart is drawn taller with area
  fills under the throughput lines, a faint grid, latest-point markers and the
  current values in its legend.
- **Anchor notes replace the built-in note editor**: notes now live in Anchor (new
  infra provider, API token or email:password). The picker offers two widgets under
  one "Notes" card — a note display widget rendering one picked Anchor note's Quill
  Delta content, and a create-note widget posting straight to Anchor; the old
  in-config markdown editor, its toolbar and the legacy-markup converter are deleted
  (existing note widgets need the Anchor connection and note picked in their settings).
  The display widget also edits inline in the normal view with the same rich-text
  toolbar and debounced autosave to Anchor, and the create widget's success note
  dismisses itself after a few seconds.
- **AdGuard query log**: the widget now lists the whole recent query log instead of
  only blocked queries, colouring rows by outcome (blocked red, whitelisted allowed
  green, rewritten yellow, plain pass-through uncoloured) with full details (domain,
  type, client, time, answer, upstream) on hover; row times show the clock time only.
- **Speedtest Tracker replaces the built-in measurement**: the Speedtest widget no
  longer measures the uplink itself (the Cloudflare/LibreSpeed engines, the stored
  history and the scheduled runner are gone); it reads results from a Speedtest
  Tracker connection (new infra provider, Sanctum bearer token), shows the Ookla
  server name instead of a HomeHub-server caption, and its run button queues a test
  in the tracker. Existing speedtest widgets need the connection picked in their
  settings.
- **AdGuard Home provider and widget**: a new infra connection (Basic auth against the
  Pi's control API) with a widget showing protection state and version, query/blocked
  counters, average processing time, a protection on/off toggle and the recent blocked
  queries. The Speedtest Tracker connection should use the tracker's internal address
  (`http://speedtest`), not the external domain behind the proxy auth.
- **CrowdSec count badge only when meaningful**: the per-address ban-count badge now
  shows only above one ban (verified against the live stream: every address currently
  carries exactly one active decision).
- **CrowdSec grouped by address, partial IP search**: the decision list renders one
  row per address with a count badge for its bans (unban lifts them all at once), and
  the IP check matches partial input (even a single digit) against the loaded list
  instead of demanding a complete address from LAPI.
- **CrowdSec countries, IP check and averages**: decision rows gain country/ASN from
  an offline GeoLite2 lookup baked into the image (alert sources covered only a
  handful of mostly-CAPI bans), shown as full country names in the hover details; the
  header cards become Total (active + expired from the stream) / Current bans /
  Countries (with a per-country summary on hover); an IP check box with a clear button
  looks up the decisions covering one address or range; rows sharing one address show
  a ×N badge, and the list renders every active ban (memoized rows, so the live
  countdown stays cheap); the Speedtest widget gains an averages card under its
  history chart.

## [0.6.15] — 2026-12-12

### Fixed

- Keep connection credentials on their own origin across redirects and refuse cross-origin body forwarding.
- Preserve ownership filters when reading MySQL update results.
- Store uploads and avatars in the persistent data directory with every database dialect and honor DATA_DIR.
- Pin TLS certificate probes to a checked IP and cache certificates separately by host and port.
- Check sessions against the database on every request so revocation applies immediately, and hide expired sessions in the profile.
- Track tomorrow and today birthday reminders separately so an advance reminder does not suppress the birthday itself.
- Normalize fractional notification limits to integers instead of sending invalid LIMIT values to the database.
- Reserve single-use invitations before account creation and consume them as soon as the account exists.
- Send browser push and Shoutrrr notifications through checked, bounded network transports; reject blocked legacy push endpoints at delivery time.
- Repair MySQL bootstrap defaults and oversized indexes, resume interrupted DDL migrations, install actual cascading foreign keys, and store container memory as 64-bit values on MySQL/PostgreSQL.
- Allow multiple connections to the same provider at different base URLs and apply opted-in self-signed TLS settings to the generic proxy.
- Reject backslash redirects and hide other users' page names in shared upload references.
- Reconcile browser push subscriptions after account/key changes and unsubscribe on sign-out.
- Normalize Home Assistant weather units and forecast dates, fetch sensor history in batches, scope entity alerts by connection, and reject failed OpenWrt RPC results.
- Read all Immich search pages and allow failed photos to retry; inspect the running Docker image by ID and preserve immutable digest references.
- Preserve Telegram multi-chat targets, bound notification state keys, keep all security events across timestamp boundaries, and scope backup notification latches by connection.
- Preserve saved checklist ticks in the editor and duplicates, flush pending layouts on navigation/page hide with response checks, and retain start-page identity after renaming.
- Serialize first-run setup and enforce a unique bootstrap account in the database; make start-page initialization and concurrent page naming idempotent and reserve the home slug.
- Protect Docker log streaming with checked connection-time DNS, cancellation, outbound proxy and connection TLS settings; preserve UTF-8 characters across streamed chunks.
- Reject untrusted browser origins on API mutations, require owned widget connections in background tasks and saved configs, validate Docker identifiers at every call, and serve only verified raster camera/Immich previews.
- Normalize connection uniqueness conflicts to 409 and cap base URLs at the MySQL-compatible length of 191 characters.
- Atomically deduplicate unread bell notifications, release their keys when read, serialize metric/image writes across processes, and recover concurrent watcher state inserts.
- Report actual push delivery, invalidate 3x-ui sessions after credential changes, and reject malformed 3x-ui/HomeBro responses instead of recording healthy empty metrics.
- Keep response widgets out of background uptime checks, batch layouts beyond 200 widgets, link image notifications to the correct host, and key certificate alerts by URL instead of list position.

### Changed

- Cache npm/Go downloads during Docker builds, stage the migration drivers' dependency closure before the application build, and compile the pinned notification sender from source.
- Forward shutdown signals from the container entrypoint; enable Compose init, a shutdown grace period and no-new-privileges.
- Exclude server-only Compose, local tooling and TypeScript build metadata from the Docker context; test the Go sender in CI and track its dependencies with Dependabot.

## [0.6.14] — 2026-12-12

- **Profile notifications and active sessions, as in FinApp**: the push card now follows
  FinApp's state machine (unsupported / subscribed with test+disable / no keys hint /
  enable), the shoutrrr card swaps Save for Test+Disable once stored, and an "Active
  sessions" section lists the user's sessions with per-session and terminate-others
  actions.
- **Notifications actualized for the new widgets**: full Proxmox storages (90% latch),
  failed backup runs, failed replication syncs and HA resources that won't start now
  ring too, the 3x-ui panel going silent or Xray stopping is watched, and an
  unreachable OpenWrt router rings after several failed polls (the node-down edge
  also accepts PVE's "online" state now). Forkop became protocol cards with the
  active one first, and cluster guest bars are labelled CPU/MEM.
- **Infra widgets restyled like System**: Proxmox node/guest cards use System-style
  metric tiles, storages became bordered cards with full-width bars, the RRD charts
  match the System chart height, the 3x-ui panel snapshot uses the same metric tiles,
  and the OpenWrt widget gained the router uptime line and a devices heading.
- **Proxmox node-name and RRD path fixes**: widget configs saved with the old
  `node/<name>` node value are normalized in the client, and guest RRD now uses the
  `qemu` path segment.
- **Proxmox widget fixes from the first live run**: QEMU guests (type `qemu`) are no
  longer dropped from the cluster view, node names no longer carry the `node/` prefix
  into API paths, cluster tasks are fetched without the unsupported limit/type
  parameters (sliced locally), HA reads its resources/groups endpoints directly, and
  every non-resources call now goes through the `/api2/json` prefix it was missing.
- **The full Proxmox family under one picker card**: beside the cluster overview, the
  picker now offers a node card (cpu/mem/swap/load/root disk), a guest card (status,
  usage bars, start/stop/shutdown/reboot with a confirmation, snapshots), storages
  with usage bars, recent cluster tasks, backup jobs with their runs, cluster info
  (version, quorum, online nodes), RRD history charts for a node or guest,
  replication jobs, HA resources and groups, and one node's network interfaces.
- **Proxmox token ID field in the connection form**: one field takes the token owner
  (`root@pam!homehub`) beside the bare secret, and the full `PVEAPIToken=…` header is
  assembled from them (the notification watcher uses the same assembly).
- **Proxmox token shorthand tolerated**: a secret pasted as `user@realm!id=secret` (the
  value Proxmox shows, without the `PVEAPIToken=` prefix) now gets the prefix added by
  the client instead of a 401.
- **Second 3x-ui widget, and grouped pickers**: the picker now shows one 3x-ui card
  opening into the panel widget and a new traffic widget (total-speed chart with
  sent/received rates, period average and cumulative totals, plus a connections chart
  with TCP/UDP counts), and one OpenWrt card opening into the router widget and Forkop.
- **Forkop widget for OpenWrt**: a second widget beside the router one, over sing-box's
  Clash API — it shows the selector group's current connection type and its measured
  delay, lists every protocol with its delay, and switches the group on click (with a
  confirmation).
- **Markdown toolbar in the note editor**: undo/redo, bold/italic/underline/strike,
  coloured highlight, headings, lists and checklist, indent/outdent, quote, code, link
  and image buttons around the textarea selection; the note renderer learned the matching
  syntax (strike, underline, highlight, quotes, code blocks, checklist items, nested
  lists and images).
- **OpenWrt over self-signed HTTPS**: connections can now opt into skipping certificate
  verification (a checkbox in the connection form, for the router and similar panels),
  and the ubus login uses the zero session rpcd expects instead of null — the router
  widget and the new-device watcher work against a stock self-signed LuCI.
- **Immich moved to infrastructure connections**: like Proxmox and OpenWrt, Immich now
  lives among the infra providers in Settings → Connections instead of the integration
  packs (an Immich connection created as a pack keeps working and can be recreated as
  infra).
- **Profile and notifications styled as in FinApp's settings**: the profile page is now
  sections stacked like FinApp's settings (serif section headings, no outer card), the
  notifications area is split into the same three bordered cards (push, VAPID keys,
  shoutrrr) with the test buttons living in their cards, and the per-source switch groups
  start collapsed — all of them except account security.

## [0.6.13] — 2026-12-11

- **Proxmox, OpenWrt, 3x-ui and Immich widgets**: proxmox shows cluster nodes with their
  guests, openwrt the router's board line and DHCP leases, 3x-ui the panel snapshot (Xray,
  CPU/memory/disk) over its inbounds, and immich rotates one photo at a time from a chosen
  album or person (the rotation interval is a widget setting). Home Assistant "entity
  unavailable" notifications now ring only for entities actually placed on pages as
  widgets — a profile switch ("from all HA entities") restores the old all-entities depth.
- **Push hint in the profile**: when the VAPID keys exist but this browser has no push
  subscription yet, the profile now says so under the buttons instead of letting a test
  push silently reach nobody.
- **Shoutrrr provider picker and test, as in FinApp**: the profile's shoutrrr field gained
  the provider dropdown (the placeholder shows the picked service's address shape, a docs
  link rides along, and an address that does not match the provider — above all a bare
  token without a scheme, which shoutrrr silently cannot route — is refused instead of
  stored). A test button now sends a shoutrrr message on demand, and generic webhooks carry
  a `message` field so Gotify's `/message` endpoint accepts them. The VAPID generate dialog
  also stopped saying "regenerate" on the first generation.

## [0.6.12] — 2026-12-11

- **Every notification source, with per-source switches**: the watchers now also ring on a
  container that stopped, a status check recovering or turning slow, a certificate expiring
  (14 days, again at 3 and on expiry), a HomeBro host going silent or a disk filling past
  90% (local host included), Home Assistant sensors going unavailable, running low on
  battery, tripping leak/gas/smoke, and trackers arriving/leaving home, FinApp budgets at
  80% and over 100%, negative accounts and debts due today/tomorrow, Familee birthdays a
  day ahead, account-security events (new-device sign-in, new user, password change, 2FA
  off), Proxmox nodes and guests stopping, a new MAC in the OpenWrt DHCP leases, and a new
  HomeHub release. Sources ring on the transition and re-arm when the condition clears
  (a new `notification_state` table remembers the edges across restarts), and the profile
  gained a grouped switchboard to mute any of them.
- **Push and shoutrrr channels, as in FinApp**: notifications can now also be delivered as
  browser web-push (per-user VAPID keys generated in the profile, subscriptions managed there,
  service worker included) and to shoutrrr targets (webhooks and services, via the CLI baked
  into the image with a pinned checksum). The image-update and status-down sources deliver to
  all three channels; test push and test bell buttons live in the profile too.
- **Real notifications, as in FinApp**: a notifications table (message keys + params, so the
  bell speaks the reader's language), `notifyUser` with unread-duplicate suppression, and a
  working header bell — unread badge polled every minute, list on open, mark-read on open with
  a deep link to the subject, and read-all. The first sources: a container image gaining an
  update in the registry, and a status check going down.

## [0.6.11] — 2026-12-11

- **System charts fit the card**: the full-width graphs stay one per row, but tighter spacing
  between them (and a slightly shorter chart line) lets a host's graphs fit a standard card
  instead of scrolling, with load/uptime pinned to the bottom.

- **Real panel search**: Ctrl+K now searches everything — pages, links inside link widgets,
  widgets by caption/text/names/entities, connections, live Home Assistant entities by friendly
  name and FinApp transactions by note — grouped with icons and highlighted matches; widget
  results deep-link to the card (it scrolls into view and rings for a moment), recent picks
  are offered when the query is empty, and the palette gained actions (add a widget, toggle
  theme, new page).

## [0.6.10] — 2026-12-11

- **Live container logs**: with Follow on, the logs viewer now streams a real tail
  (`follow=1` through a server-sent stream with incremental frame demultiplexing) instead of
  re-reading the last lines every five seconds, and multi-line tracebacks render as one
  highlighted error block instead of plain unlabelled text.
- **Logs drawn like Dozzle's**: a level accent bar and wash per row, the level as a coloured
  dot and word instead of a pill, the message bright with `key=value` pairs muted, and full
  date+time timestamps (including the `MM/DD/YYYY` shape).
- **Link tiles and a red close button**: the link widget's cards arrangement now draws as
  container-style tiles (the older icons arrangement draws the same way) under the name
  "Icons", and the widget editor gained a red circular close button in its top-right corner.
- **Copy the pull command from the update dot**: the yellow update dot on a container tile (and
  the update banner on the single card) now copies `docker pull <image>` — with the tag from
  the image as configured (a pinned version stays pinned, a bare name or `latest` pulls
  `:latest`) — and turns into a green check so the copy is visible.
- **Per-link availability**: each link can override the widget-wide availability dot (show or
  hide it just for this link), and the list view of links now shows the host under the name.
- **Clock caption and city**: with the caption off the city disappears too; with it on, the
  caption shows the owner's label when given, else just the city name (never the full
  "city, region, country" label).
- **Container dot menu no longer clips**: in the tiles view the actions menu now opens in a
  portal fixed to the viewport, so it fits at the grid edges instead of needing a scroll.

## [0.6.9] — 2026-12-11

### Fixed

- **Removed widget types no longer masquerade as notes**: pages still holding a deleted widget
  type now show its empty, deletable card instead of a note-shaped fallback.

### Changed

- **Certificate expiry lives in the hover tooltip**: the status checks no longer spend row
  width on the certificate, so check names stay readable; hovering a name shows the address
  and the days left on its certificate together.
- **Refresh buttons reveal on hover**: the caption's manual-refresh button stays hidden until
  the cursor is over the widget (keyboard focus still reveals it) — hovering anywhere on the
  widget now reveals it, not only the caption line.
- **Clock city search**: the clock settings gained a city search (in any language, answered in
  the panel's language) that sets the timezone and keeps the chosen city name on the widget
  instead of the English zone tail; hand-typed zones still derive their label as before.
- **Clock dials**: the analog clock gained a choice of faces — minimal (the current hour as a
  number), classic (full numerals and pointed hands), sport (bold bars with a seconds progress
  ring) and a 24-hour military dial — with a smoothly sweeping second hand everywhere and
  seconds shown small in the digital view.
- **Links redesigned**: cards are now wide tiles with the mark in a tinted tile, the name and
  its host, and an arrow on hover; list rows and icon tiles share the same tinted mark, group
  subheadings show their link count, and an optional availability dot (checked like the status
  widget) can be turned on per widget. The container logs viewer is drawn like Dozzle's — a
  dark terminal panel with muted timestamps, level badges, kept ANSI colours, search, wrap
  and follow-tail, and download.

## [0.6.8] — 2026-12-11

### Added

- **Home Assistant, as separate widgets**: the one combined widget is split the finapp way — under
  one "Home Assistant" card in the picker: a control widget (one device with its domain's own
  controls: a light's brightness, a fan's percentage, a cover's buttons and position, a climate's
  target temperature and mode, a media player's transport and volume, a lock, a vacuum's commands,
  a humidifier, a select's options, a number's slider, scenes/scripts/buttons), a sensor widget
  (a reading or a chart), a list widget (rows with small controls and optional mini-charts), a
  tiles widget (tinted by state) and a camera widget (a snapshot refreshed on a timer). The
  editors offer only the devices the user's Home Assistant actually has, of the domains each
  widget works with, and every service call is allowlisted per domain on the server.
- **The old combined finapp and Home Assistant widgets are removed from the code**: pages still
  holding them show an empty card that can be deleted in edit mode.
- **Grouped links, a markdown note and a checklist**: links can carry a group name and sit under
  its subheading; the note renders light markdown (bold, italic, code, links, lists, headings);
  and a new checklist widget ticks items off right on the dashboard (saved back to its config).
- **Richer status, container, system and weather widgets**: checks show the last response time
  and, for https, the days left on the certificate; the response mode can extract one JSON path
  and the service mode shows the version a service reports; in both container arrangements the
  state dot opens the start/stop/restart menu with the logs viewer inside it; the system widget can
  stack several hosts and shows network throughput and CPU temperature where the host reports
  them; the weather widget gained an hourly strip, a week of forecast and a °C/°F choice.
- **FinApp accounts as their own widget**, next to the other blocks.
- **Home Assistant extras**: list and tiles can group devices by kind (power, climate, covers,
  media, locks, scenes, sensors, …), tiles can show camera snapshots and sensor mini-charts, and
  the control widget gained fan preset modes and climate fan modes.

- **One caption everywhere**: links, note, checklist, clock, status, container, system and weather
  share the same small caption (mark plus the owner's label or the widget name) with the same
  "Show label" toggle the project widgets already had; data widgets also gained a manual-refresh
  button in the caption and skeleton placeholders while loading instead of "Loading…" lines.
- **Smarter starting sizes and auto-height**: widgets are added at a size that suits them (a
  camera and a list start bigger than a balance), and list-like widgets (links, Home Assistant
  list/tiles, checklist) fit their height to their content.
- **Duplicate a widget** from its card in edit mode, and **refreshed picker previews** for the
  system, sensor and note widgets (plus new ones for checklist and FinApp accounts).

- **The add-a-transaction form fits a standard widget**: its fields, the expense/income switch
  and the submit button use the compact height now, so the whole form fits the default 3x2 card
  without scrolling.

## [0.6.7] — 2026-12-11

### Added

- **A caption toggle for the project widgets**: the finapp widgets (combined, each block and the
  form), the familee widget and the Home Assistant widget share one caption now — the project's
  mark plus the owner's caption, or the project name when no caption is set — and a "Show label"
  checkbox in their settings turns it off entirely. The finapp caption itself is now the small
  uppercase line of the familee widget instead of the big tiled header.

## [0.6.6] — 2026-12-11

### Added

- **Grouped widget picker**: the "add widget" window now shows one FinApp card (with a chevron);
  opening it shows the group's own window — the seven standalone finapp widgets — with a Back
  button to the full list. Groups are declared in `WIDGET_GROUPS` (`src/lib/widgets.ts`), so the
  next project's widgets join the same way.

## [0.6.5] — 2026-12-11

### Fixed

- **Every widget string comes from the translations**: a full pass over all the widgets found no
  hardcoded captions left, just two spots that now follow the panel language — the analog clock's
  accessible name goes through the translations instead of a literal, and the status widget's
  check time is formatted in the panel locale instead of the browser's. The Russian and English
  message files stay in exact key parity (496 keys).

## [0.6.4] — 2026-12-11

### Added

- **Each finapp block is now its own widget**: balance, month, categories, budgets, debts and
  upcoming payments can be added separately (plus the add-a-transaction form as its own widget),
  each with just a connection and an optional caption to choose. The picker offers the seven
  standalone widgets; pages already built with the combined "FinApp" widget keep working and keep
  their chosen blocks and mode.

### Changed

- **The add-a-transaction fields are labeled and filled**: every field now carries its caption
  above it and a leading icon, on a softly filled background at full height, instead of bare
  small inputs with placeholder-only labels.

## [0.6.3] — 2026-12-11

### Changed

- **The FinApp widget is redesigned**: the summary now opens with the finapp mark and a balance
  hero card (with the account count), the month is two income/expense cards over a proportion bar
  with the net below, categories carry a share bar under each row, budgets are cards with a percent
  badge and what is left (or over), debts are two cards plus the nearest due debt, and upcoming
  payments get a calendar date tile. The add-a-transaction form switches expense/income with a
  segmented control and confirms a saved transaction in green. The settings, the data and the
  finapp API calls are unchanged, so existing widgets keep working as they are.

## [0.6.2] — 2026-12-11

### Added

- **Provider sign-in management and TOTP 2FA in the profile**: the profile
  page now detects passwordless (provider-only) accounts and hides the
  password form behind a "managed by the provider" note, shows whether the
  OIDC sign-in is linked and can link/unlink it manually (while a password
  remains as a fallback), and lets password accounts enable TOTP two-factor
  authentication with QR enrollment and one-time backup codes. Password
  sign-in then asks for the second factor; provider sign-in keeps relying on
  the provider's own login, as the better-auth plugin only challenges the
  credential endpoints. This adds the `two_factor` table and the
  `two_factor_enabled` user flag in all three database dialects.

## [0.6.1] — 2026-12-11

### Fixed

- **OIDC sign-in can actually be started and stays invite-only**: the sign-in
  and first-run screens now show a provider button (`OIDC_PROVIDER_NAME` sets
  its label) when `OIDC_ISSUER`/`OIDC_CLIENT_ID`/`OIDC_CLIENT_SECRET` are set,
  `OIDC_ISSUER` accepts the provider's base issuer URL (the discovery document
  URL is derived from it; a full discovery URL works too), a partial OIDC
  configuration fails fast instead of silently hiding the button, and a
  provider name falls back to `preferred_username`/given name/email when the
  `name` claim is missing. Most importantly, account creation is now gated in
  the create-user hook — the first user (setup form or first OIDC sign-in)
  becomes the administrator, everyone else still needs an invitation, and an
  OIDC sign-in only ever enters an existing (invited) account, linked
  automatically when the provider marks the email verified. Register
  `<BASE_URL>/api/auth/callback/oidc` as the redirect URI at the provider.

## [0.6.0] — 2026-12-11

### Changed

- **The database is a choice, not a lock-in**: SQLite stays the default (zero-config), and
  `postgres://…` or `mysql://…` in `DATABASE_URL` run the same app on PostgreSQL or MariaDB —
  schema copies and migration sets per dialect, chosen by the URL scheme.
- **A standalone runtime image** (like Familee's): the published image drops from 350 MB to
  about 97 MB; the Postgres/MySQL drivers the migrator loads directly are staged explicitly.

## [0.5.0] — 2026-12-11

### Changed

- **One API error envelope**: every error response now carries a stable `error` code and a
  localized `message` (the bare codes in the API routes go through `apiErrorBody()`; validation
  responses keep their `issues`, the upload conflict keeps `usedBy`). Familee and FinApp follow
  in the same batch series.
- **A shared Modal window** (`src/components/modal.tsx`), as in FinApp: backdrop click, Escape
  and scroll lock. The add-widget picker uses it, so it now also closes on Escape.
- **The server deployment joins the common server compose**: HomeHub now runs from the main
  server compose (`compose.server.yml` in the pack, `HH_*` settings in the main `.env`) behind
  Traefik on its own subdomain, like Familee and FinApp. The data directory, the database and the
  secrets are unchanged; the direct host port is gone.

## [0.4.33] — 2026-12-11

### Changed

- **The agent is HomeBro now**: the provider label in Connections and the System widget hint
  follow the agent project's rename, and both READMEs point at the new repository
  (`John710/homebro`, image `ghcr.io/john710/homebro`). The provider id (`agent`), the token
  and the URLs already configured do not change.

## [0.4.32] — 2026-12-11

### Changed

- **Dependencies updated to the latest versions**, pinned exactly as always: lucide-react,
  next-intl, daisyui, tailwind-merge and @types/node refreshed, and TypeScript goes 5.9 → 7.0
  (the typecheck and the production build both pass on it).

## [0.4.31] — 2026-12-11

### Changed

- **Suite hygiene, aligned with familee and finapp**: a public `GET /api/health` liveness probe
  and a matching compose healthcheck; ESLint (and its config) removed — Biome is the only linter,
  as in the other apps, and `format` now runs `biome check --write .` like `npm run format` there.

## [0.4.30] — 2026-12-11

### Changed

- **One localization standard for the household suite** (ADR 0005, as in familee): each
  `messages/<code>.json` now names its language under `locale.name`, and the switchers read the
  names from the files through a server helper instead of a static map in code — adding a
  language is dropping in one translated file. The same standard was applied to finapp the
  same day.

## [0.4.29] — 2026-12-11

### Changed

- **Every user-facing string is translated**: widget type labels, the Docker container editor, the
  icon picker, provider and integration-pack texts, the seeded template titles, byte sizes and
  uptimes, the 404 page and the metadata description now come from `messages/*.json` via
  `useTranslations()` instead of hardcoded Russian in components.
- **Server errors are localized by code**: the HTTP client and the SSRF guard throw message codes,
  and the API routes translate them into the reader's language; the auth forms map better-auth
  error codes to translations. Internal log and validation messages are English, as the code
  comments are.

## [0.4.28] — 2026-12-10

### Added

- The **"Link" widget got a caption and a third arrangement**: the caption (with the link mark) sits
  above the buttons, as the familee widget draws its own, and the new "icons" view lays the buttons
  out as square tiles in a grid — the shape the "Containers" widget uses for its services.
- The **Home Assistant widget got the "icons" mode**: the chosen entities as square tiles, the name
  above and the state below ("on"/"off" for a switch — a tap toggles it, the reading for a sensor).
  Its caption is drawn with the Home Assistant mark on top of the card, in every mode.

## [0.4.27] — 2026-12-10

### Changed

- **The reading of a Home Assistant sensor now fills its card**: in the "charts" view the current
  value is drawn across the whole card, over the chart, instead of a small number in the corner
  (`Sparkline` gained an `overlay` mode).
- **"Sign out" is red in the profile menu**, as in the other apps of the household.

## [0.4.26] — 2026-12-10

### Changed

- The **FinApp icon in the built-in set is the app's current mark**: `public/icons/finapp.svg`
  (the wallet from finapp's own favicon) replaces `finapp.png`, the old green square with a ruble
  sign, so all three services of the household are drawn in the same style. The icon is served
  locally, without asking selfh.st.

## [0.4.25] — 2026-12-10

### Added

- The **version line in the footer now carries the GitHub mark** and links to the project, and it
  announces a newer release when there is one: `GET /api/version` asks GitHub at most once every six
  hours (a failed check is retried after ten minutes), so a page never waits on it, and a panel with
  no way out simply shows its version. The release helpers (`parseVersion`, `compareVersions`,
  `isNewer`, `versionFromRelease`) live in `src/lib/app-version.ts`, as in familee and finapp.

## [0.4.24] — 2026-12-10

### Added

- A **“FinApp” widget**: the blocks the owner chooses — the balance, the month's income and expense,
  the top categories, the budgets, the debts and the upcoming payments — or a small form that adds a
  transaction. It is offered only when a finapp connection exists; the API token stays on the server.

## [0.4.23] — 2026-12-10

### Added

- The profile menu links to the project: “Star on GitHub” and “Have an issue?”.

## [0.4.22] — 2026-12-10

### Added

- “Weather” widget: two sizes — **large** (the reading, the details and the four-day forecast) and
  **small** (today only, for a normal card).

### Fixed

- “Weather” widget: picking a city no longer clears the field — the chosen place stays visible.
- “Home Assistant” widget: the chart averages the period into fixed buckets, so a sensor that
  changes every second no longer draws a jagged line.

## [0.4.21] — 2026-12-10

### Added

- “Home Assistant” widget: two modes, as in the container widget — **one** entity shown large (a
  switch becomes a big button, a sensor a large reading) or **several** as a list. A single sensor
  can also be drawn as a **chart** of its history (taken from Home Assistant's own recorder).

## [0.4.20] — 2026-12-10

### Added

- A **“Weather” widget**: the current reading (temperature, what it feels like, wind, humidity,
  precipitation) with an icon for the weather, plus a four-day forecast.
- Its source is chosen in the settings: **Open-Meteo** (a city search, no key needed) or a **Home
  Assistant** `weather.*` entity — the choice appears only when Home Assistant is connected.

## [0.4.19] — 2026-12-10

### Changed

- The “Edit” button in the builder is an icon that unfolds its label on hover (or on keyboard focus).

## [0.4.18] — 2026-12-10

### Added

- “Home Assistant” widget: a switch-like device (light, switch, input_boolean, fan) shows a button
  that toggles it, and a sensor shows its reading with an icon for its kind (temperature, humidity,
  battery, power, …).

### Changed

- “Home Assistant” widget: the picker offers only switches and sensors, so the hundreds of
  automations, updates and scripts no longer drown the useful devices.

## [0.4.17] — 2026-12-10

### Added

- A **“Home Assistant” widget**: pick the connection, then any of its devices (with a search) — the
  state of each is shown with a light and refreshed every ten seconds.

### Changed

- **“Uptime”, “Infra” and “API” are one widget, “Status”,** with a mode: _checks_ (a list of addresses
  with the availability bar), _service_ (one service through a connection, with a light) and
  _response_ (the raw answer of a request). Existing widgets are converted automatically
  (`0009_status_modes`).
- The **“Birthdays” widget is gone**: it showed the same list as “Familee”, which stays. Existing
  widgets become “Familee” ones (`0010_birthdays_to_familee`).
- The **“Add widget” window is a grid of three cards per row**, each with a small schematic of the
  widget. “Familee” and “Home Assistant” are offered only when a connection of theirs exists.
- Widget names start with a capital letter everywhere (“Familee”).

## [0.4.16] — 2026-12-10

### Changed

- The page form in the settings no longer asks for a template: a page is created blank and filled in
  the builder.
- The pages appear in the top bar (the current one is highlighted), so switching a page takes one
  click.

## [0.4.15] — 2026-12-10

### Added

- The “System” widget shows which host it belongs to (the machine icon and the connection name), so
  several hosts on one dashboard are told apart at a glance.

## [0.4.14] — 2026-12-10

### Build and release

- The Docker image is published to GHCR for `linux/amd64` and `linux/arm64` on a version tag: each
  architecture is built on a runner of that architecture and the two digests are joined into one
  manifest list (`.github/workflows/docker.yml`), so the same tag installs on a server and on a
  Raspberry Pi.

## [0.4.13] — 2026-12-10

### Added

- The icon gallery shows a delete button on hover (the same red cross the dashboard widgets use);
  a used icon keeps its mark and cannot be removed.

## [0.4.12] — 2026-12-10

### Added

- **An icon library.** Wherever an icon is chosen (a link widget, a connection, a page, …) the
  already uploaded icons are offered in a gallery with a viewer, so the same icon is reused instead
  of being uploaded again.
- **“Uploaded icons” in the settings:** each icon shows whether something uses it; a used icon is
  marked and cannot be deleted (the server refuses it too).

### Changed

- The agent connection's icon is an uploaded icon now (the machine type icon stays the default), not
  an inline image.

## [0.4.11] — 2026-12-10

### Added

- **Remote hosts through the HomeHub agent** (a separate project, `homehub-agent`; image
  `ghcr.io/john710/homehub-agent`): a tiny service for another host that reports its metrics and,
  optionally, its Docker API, behind a token.
- **Remote hosts in the “System” widget:** choose “This host” or an agent connection in the widget
  settings; every host keeps its own history (`0008_system_host_history`).
- **Agent connections** in the settings: the machine type (server, Raspberry Pi, NAS, router,
  computer, laptop, other) with a built-in icon and an optional uploaded one.
- The “Containers” widget, the image-update check and the container history accept an agent
  connection, so a remote host's containers sit next to the local ones.

### Changed

- “System” widget: the load and uptime cards are centered.

## [0.4.10] — 2026-12-10

### Changed

- “System” widget: the 5- and 15-minute load values are stacked next to the 1-minute value, so all
  three fit even in a narrow card.

## [0.4.9] — 2026-12-10

### Added

- “System” widget: the owner chooses which metrics to show (CPU, memory, disks, load, uptime) in the
  widget settings.
- “System” widget: every disk of the host, not only the root one. The compose file mounts the host
  root read-only (`/:/host:ro`); the widget reads the host's mount table and keeps a per-disk history
  (`0007_system_disk_history`).

### Changed

- “System” widget: the load and uptime cards dropped their captions, so all three load values fit.

## [0.4.8] — 2026-12-10

### Changed

- “System” widget: the chart cards keep the caption on top and let the chart span the whole
  card, with a smaller chart height; the load and uptime cards are one-liners, with the
  5/15-minute load values to the right of the 1-minute value.

## [0.4.7] — 2026-12-10

### Fixed

- The “Birthdays”/“familee” widgets show an upstream error (for example HTTP 401 from an auth
  proxy in front of the service) instead of a misleading “no birthdays”.

### Changed

- The analog clock in the 24-hour format shows the afternoon hours as 13..23 (colour by dial
  position: 12 red, 3/6/9 green).

## [0.4.6] — 2026-12-10

### Changed

- “System” widget: the load card is compact (1-minute value large, 5/15 minutes small) with a
  hint explaining load average; the charts are shorter.

## [0.4.5] — 2026-12-10

### Changed

- The “Birthdays” widget has a “days ahead” field (1..365) appended to the URL as `days=`; the
  “familee” widget’s field allows up to 365 again.

## [0.4.4] — 2026-12-10

### Changed

- “System” widget: load average and uptime are styled as cards; the charts mode uses full-width
  horizontal chart cards stacked in a column.
- Widget skeletons follow the grid gap (no more stuck-together areas).

## [0.4.3] — 2026-12-10

### Changed

- Registration is gone for good, as in familee: the `/register` page, the registration-mode
  setting and the `REGISTRATION_MODE` environment variable are removed. A fresh install opens
  `/setup`, which creates the first administrator and then answers 404; the sign-in page sends
  there while no user exists, and accounts are created only through an invite.

### Added

- `/invite/<code>` page: an invitee opens the link, enters a name, e-mail and password, and is
  signed in. The Settings invite list now shows a copyable invite link.

## [0.4.2] — 2026-12-10

### Changed

- No public registration, as in familee: the sign-in page has no register link, a fresh install
  goes straight to the setup form, and accounts are created only through an invite code (or the
  first-run setup).
- Widget skeletons are shown in the widget positions until the grid is ready (no top-left pile-up).

## [0.4.1] — 2026-12-10

### Changed

- Code comments and test descriptions are in English; the rule is recorded in CLAUDE.md.

## [0.4.0] — 2026-12-10

### Added

- “System” widget: a numbers/charts switch with saved history (`system_stat`, sampled by the
  scheduler).

## [0.3.4] — 2026-12-10

### Fixed

- Container charts scale strictly to the history: the maximum value is drawn at the top edge.

## [0.3.3] — 2026-12-10

### Fixed

- The “Edit” button sits in the middle of the footer band (lower).
- Container charts scale to the data (steady load no longer looks like “no change”).

### Changed

- The “days ahead” maximum of the “Birthdays”/“familee” widget is 365 (was 90).

## [0.3.2] — 2026-12-10

### Fixed

- The container widget in charts mode: the cards are shorter, no scrollbar appears.

## [0.3.1] — 2026-12-10

### Fixed

- The “Edit” button is on the right, in the middle of the footer band (with “Add” above it).

## [0.3.0] — 2026-12-10

### Added

- “familee” widget: a container of familee data through a connection (API key), currently the
  birthdays.
- Container widget: a numbers/charts switch; the usage history is kept in the database and sampled
  by the background scheduler.

## [0.2.0] — 2026-12-10

### Added

- “Containers” widget: Docker through a connection (`docker-socket-proxy` in compose), modes “one
  container” (status, image, ports, CPU/RAM, start/stop/restart) and “icons” (a tile with status).
- selfh.st/icons: index search, variants (default/light/dark), auto-match by image name and custom
  uploads.
- “Uptime” widget (formerly status): a list of addresses with an availability bar; the whole check
  history is kept in the database, plus a background scheduler.
- “System” widget: host CPU load, memory, disk, load average and uptime.
- “Birthdays” widget: reads an external JSON endpoint; offered only when a familee connection
  exists.
- HUD hint (a custom tooltip instead of `title`), a shared dropdown hook (`useDismissable`) and
  provider-based confirmations (`useConfirm`).
- Image update checks: a database cache and a background scheduler; a connection has a name and a
  check interval.
- Several connections of one provider (for example, several Docker hosts).

### Changed

- Builder: the “Edit”/“Add” buttons moved to the bottom centre; the widget type is chosen in a
  separate window.

## [0.1.0] — 2026-12-09

### Added

- Foundation: Next.js 16, Drizzle + SQLite, better-auth, security libs (AES-256-GCM, SSRF guard,
  HTTP wrapper).
- Authentication: sign-in/sign-up, invites, OIDC; the first registered user becomes the administrator.
- Dashboard: pages (CRUD, slug, ordering) and page templates.
- Page builder on gridstack: drag & drop, resize, responsive breakpoints (1/6/12).
- Widgets: link, note, clock, iframe, status, api, infra.
- Connections with encrypted secrets; infra providers (Home Assistant, Proxmox, OpenWrt) and
  integration packs (finapp, familee).
- Server-side proxy guarded against SSRF.
- Admin: invites and the registration mode; profile, search, notifications.
- RU/EN localization (`messages/*.json`); a daisyUI design system (warm palette, Inter + Literata).
- “Out of the box” start: auto-generated secrets, an optional `.env`, a configurable `HOST_PORT`.
