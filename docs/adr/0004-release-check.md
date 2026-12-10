# 0004. The footer asks GitHub for the newest release

Status: accepted

## Context

The footer shows the version of the panel. Nobody knows whether it is the current one: the owner
updates a container when they remember to. The panel runs on a home server that may have no way out
to the internet at all, and a page must never wait on a remote host to be drawn.

## Decision

`GET /api/version` answers the newest release of the repository, and the footer announces it:

- GitHub is asked **at most once every six hours**; the answer is kept in the process memory.
- A **failed** check is retried after ten minutes, so an instance that comes back online learns about
  a release soon enough.
- The request times out after four seconds and never turns into an error: a panel with no way out
  shows its version and nothing else.
- The comparison is a pure function (`parseVersion`, `compareVersions`, `isNewer` in
  `src/lib/app-version.ts`), and a tag that is not a plain version is never an update.
- The route requires a session, like every other route of the panel; the version and the link are
  rendered immediately, the news arrives afterwards.

## Alternatives

- **Checking from the browser.** Needs `api.github.com` in the content policy and leaks the visitor's
  address to GitHub; the panel already has a server.
- **A daily cron inside the container.** A scheduler, a lock and a place to keep the answer, for one
  line of text.
- **No check at all.** Then the owner never learns a fix exists.

## Consequences

- Three of the household's apps now behave identically here (familee, finapp, HomeHub), which is what
  the owner asked for.
- The in-memory cache is per process; a restart re-checks once, which is fine at this scale.
- The same helpers are duplicated in three repositories on purpose: each app owns its version.
