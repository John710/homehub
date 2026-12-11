# 0005. Localization: translations only in the message files

Status: accepted

## Context

HomeHub had drifted from the familee pattern it was copied from. Most strings went through
`messages/*.json`, but components still hardcoded Russian (widget labels, the Docker editor, the
icon picker), the provider catalogs carried Russian texts in code, server errors were Russian
sentences, and the language names lived in a static map in code — so a new language meant editing
code in several places, and the English interface showed Russian in more than a few spots.

## Decision

One standard for the whole household suite, taken from familee:

- Every user-facing string lives in `messages/<code>.json` and nowhere else — no translation
  dictionaries in code, no scripts that write translations. Code and comments stay English.
- The language list is read from the message file names (`messages/*.json`), never hardcoded.
- Each file names its own language under `locale.name`; the server helper `localeNames()`
  collects them for the switchers, so adding a language is dropping in one translated file.
- Missing keys are layered over the base language (`withFallback` in `i18n/request.ts`), per key.
- Parity (identical keys, no empty values) is enforced by `npm run test:i18n`.
- Server errors carry codes (`lib/http`, `lib/ssrf`); the API routes translate them into the
  reader's language. Log and zod validation messages are English — internal text, not UI.

## Alternatives

- Keep the static `LOCALE_NAMES` map: one file less to touch per language, but it is a second
  place translations hide, and it already diverged from familee.
- Translate zod issues per request by rebuilding schemas: the UI does not show issues (it shows
  its own translated error), so this buys nothing.

## Consequences

Adding a language is now: copy a messages file, translate it, done. The price is discipline —
every new string needs both files in the same change, which the parity check enforces anyway.
