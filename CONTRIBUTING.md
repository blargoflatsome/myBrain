# Contributing to My Brain

The project's rules, for everyone who works on it. Claude Code reads them through [CLAUDE.md](CLAUDE.md).

## Set up
Follow [Getting started](README.md#getting-started) in the README. Secrets live only in `.env.local`, never in a commit.

## Before you build
- Read [PROGRESS.md](PROGRESS.md) for what's in progress, then the parts of [docs/SPEC.md](docs/SPEC.md) your change touches. The spec is the source of truth.
- Spec first: propose spec changes and get Jordan's OK before building anything new or different.
- Don't guess. If the spec is silent, ask, then write the answer into the spec.

## While you build
- One branch and pull request per change. Commits: a short summary line, then what changed and why.
- Update the spec in the same change as the code, and log decisions, with the reason, at the end of [docs/DECISIONS.md](docs/DECISIONS.md).
- Follow the rules for what you're touching:
  - [Code](docs/rules/coding.md), and [where things go](docs/rules/code-map.md)
  - [Screens, wording and styling](docs/rules/ui.md)
  - [Database](docs/rules/database.md)
  - [Tests](docs/rules/tests.md), and [when one fails](docs/rules/tests-failing.md)
  - [What lint enforces](docs/rules/lint.md)
- Keep the footer credit ([CLAUDE.md](CLAUDE.md#credit-in-the-footer-keep-it)).

## Finishing
- Run lint, types, and the tests for what changed ([commands](CLAUDE.md#commands)). CI runs everything on the pull request, and all checks must pass.
- Each merge deploys the live app. Jordan may merge any pull request; Serendipisea may merge their own, and push its migrations to dev and prod first ([how](docs/rules/database.md#migrations)). Anyone else: only when Jordan says.
