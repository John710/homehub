# 0002. Loopback and link-local addresses stay blocked

Status: accepted

## Context

HomeHub reaches other machines of the home network on behalf of a widget (an agent on a Raspberry Pi,
a Home Assistant instance, a service's health endpoint). The panel runs in a container next to other
containers, so an address the browser cannot reach may still be reachable **from the panel** — and the
panel is where the request is made from. A widget that can be pointed anywhere is a way to read the
Docker socket, the cloud metadata service (169.254.169.254) or another container's admin port.

## Decision

Outbound requests go through one guard (`src/lib/ssrf.ts`) with two levels:

- **Private ranges are a setting.** `ALLOW_PRIVATE_NETWORKS` and `ALLOWED_HOSTS` decide whether the
  panel may reach 10/8, 172.16/12, 192.168/16 and friends. On a home network this is on.
- **Loopback and link-local are never allowed**, whatever the settings say: 127.0.0.0/8, ::1 and
  169.254.0.0/16 (the cloud metadata service) stay blocked.

The guard resolves the host name first and checks **every** address it resolves to, so a name that
points at a private address is caught the same way a literal is. Redirects are followed by hand, and
each hop is checked again.

## Alternatives

- **A blocklist of known-bad hosts.** Misses the next one.
- **Trusting the settings entirely.** `ALLOW_PRIVATE_NETWORKS=true` would then also allow the Docker
  socket's host and the metadata service — the two addresses an attacker wants most.
- **Doing the check in the browser.** The browser's network is not the panel's.

## Consequences

- A widget cannot point at `localhost` even deliberately; a service in the same compose file is
  reached by its container name instead.
- The guard is the one place to audit, and it has unit tests for every range.
- The proxy and every connection call must go through it — a new fetch that bypasses `httpRequest`
  is a bug, not a shortcut.
