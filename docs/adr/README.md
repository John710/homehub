# Architecture decisions

Decisions that shape HomeHub are written down here once, in one page: what we decided, why, and what
it costs us. The point is that in six months "why is the panel built this way?" has an answer that is
not a guess.

The practice is borrowed from [Securo](https://github.com/securo-finance/securo) (AGPL-3.0) — the
same folder exists in finapp and familee.

## How to write one

- One file per decision: `NNNN-short-title.md`, numbered in order, never renumbered.
- A decision that changes is **superseded**, not edited: write a new ADR and mark the old one
  `Superseded by NNNN`.
- Keep it short: the problem, the decision, the alternatives, the price.
- Write it **before** the code, so the code has something to follow.

## The shape

```md
# NNNN. Short title

Status: proposed | accepted | superseded by NNNN

## Context

What forced a decision: the constraint, the problem, what the code looks like today.

## Decision

What we do, in the present tense, precisely enough to implement.

## Alternatives

What else was on the table and why it lost.

## Consequences

What becomes easier, what becomes harder, what we now have to maintain.
```

## Index

| #                               | Decision                                               | Status   |
| ------------------------------- | ------------------------------------------------------ | -------- |
| [0001](0001-http-layer.md)      | The HTTP layer is route handlers under `src/app/api/*` | accepted |
| [0002](0002-ssrf-guard.md)      | Loopback and link-local addresses stay blocked         | accepted |
| [0003](0003-secrets-at-rest.md) | Connection secrets are encrypted with a key of our own | accepted |
| [0004](0004-release-check.md)   | The footer asks GitHub for the newest release          | accepted |
| [0005](0005-localization.md)    | Localization: translations only in the message files   | accepted |
