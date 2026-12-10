# 0001. The HTTP layer is route handlers under `src/app/api/*`

Status: accepted

## Context

Next.js offers two ways to write server-side code from a component: **server actions** (a function
called directly from a form or a button) and **route handlers** (an HTTP endpoint). HomeHub's widgets
do not only talk to their own database: the panel calls the APIs of other projects of the household
(familee, finapp) and its own widgets fetch through `/api/proxy`. Those calls need a URL, a method, a
status code and a body — a contract, not a function call.

## Decision

Everything the browser asks for goes through `src/app/api/*` route handlers. No server actions.

- A widget, a settings form or a page fetches `/api/...` like any other client would.
- The proxy (`/api/proxy`) is one of those handlers, so a widget's outbound request is guarded by the
  same SSRF rules as the panel's own.
- Server components may read the database directly (they run on the server anyway); what they may not
  do is mutate through an action.

## Alternatives

- **Server actions everywhere.** Less code per form, but no URL to point a widget or another project
  at, no status codes, and the SSRF guard would have to be reimplemented per action.
- **A separate backend service.** A second container, a second deployment, and the panel's session
  would have to be shared.

## Consequences

- Every mutation has an endpoint, which is also what makes the panel scriptable (and what the
  integration API of familee and finapp mirrors).
- More boilerplate per form: a handler, a fetch, an error path.
- The rule is written down here because it is easy to break for the sake of one small form.
