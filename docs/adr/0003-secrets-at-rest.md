# 0003. Connection secrets are encrypted with a key of our own

Status: accepted

## Context

A connection holds what a widget needs to talk to a service: an API token, a long-lived Home
Assistant token, a password. The panel stores them in its SQLite file, in `data/` on the owner's
server. A database copy (a backup, a `docker cp`, a volume snapshot) must not hand somebody the
tokens of every service of the house.

## Decision

A secret is encrypted at rest with **AES-256-GCM**, under a key that lives beside the database but
not inside it:

- `APP_ENCRYPTION_KEY` comes from the environment; if it is unset, the entrypoint generates one and
  writes it to `data/`, where it survives restarts and stays out of git.
- Only the secret columns are encrypted; the rest of a connection (name, base URL, auth type) is
  plain, so the panel can list connections without the key.
- The key is never sent to the browser and never logged; a connection's JSON for the interface
  carries a masked preview instead.
- `AUTH_SECRET` (sessions) is separate from the encryption key: rotating one must not invalidate the
  other.

## Alternatives

- **Plain text in SQLite.** A backup leaks everything.
- **Encrypting the whole database.** SQLite is then unreadable to `sqlite3` for debugging and to any
  migration tool, and the key still has to live somewhere.
- **A key stored in the same row.** Encryption that travels with its ciphertext is decoration.

## Consequences

- Losing `data/APP_ENCRYPTION_KEY` loses the secrets (they have to be typed in again); this is stated
  in the README, and the entrypoint only generates the key when it is missing.
- `data/` must never be committed, which `.gitignore` and the deployment notes enforce.
- A new secret column must go through the same helper; a plain-text token added later would be a bug.
