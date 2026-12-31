# Tests

Read before adding, changing, running or reviewing a test. Browser tests: [tests-browser.md](tests-browser.md). Failing or flaky: [tests-failing.md](tests-failing.md).

## Write one only if
1. **It catches a real bug** no other test catches. "Coverage" is not a reason.
2. **It isn't a copy:** a variation is a new row in an existing table (`it.each`).
3. **It goes red:** break the line it guards, see it fail, put it back.

- Name it after the spec rule it proves: `describe('SPEC §5 Trophies: streaks', ...)`.
- Test as low as possible: pure function → store with fakes → browser. Browser tests only for what a browser shows: wiring, keyboard and focus, windows, touch, offline, accessibility, 320 px.
- axe (WCAG 2.2 AA) runs over every page; a new page or window gets one. Typed text: a long sentence, a paragraph and a pasted link at 320 px, no sideways scroll, once per screen.

## Don't test
- Wording, the framework or libraries.
- How code does it (which function ran, spy counts, private state). Check what a person sees or what was saved.
- One-off structure, order or styling: it only changes on purpose. Layout tests prove a shared piece is the same everywhere.
- A rule already proved, here or at a cheaper level.

## Keep them steady
- Find by role, label or test id; wording from the messages file.
- Pin the clock for anything time-based.
- No fixed waits, no real network. Wait for the result, data included, before measuring.
- Each test sets up its own data and passes alone.
- Real input where it matters (typing, swipes).
- No `.only`; a skip says why.

## Running
- After a change: lint, types, and only the tests for what changed. Don't rerun a pass unless something changed.
- Heavy checks (lint, build, types, browser tests) one at a time, never in parallel or beside a dev server; stop it first.
- Restart the dev server before a full browser run.
- Full suite and phones: CI on every PR; locally only when asked. Commands: [CLAUDE.md](../../CLAUDE.md#commands).

## Where and how
- All tests in `src/tests/`: `unit/<feature>/` (Vitest, most tests), `integration/` (Vitest against dev), `e2e/<feature>/` (Playwright; helpers in `e2e/support/`), `db/` (SQL checks, `npm run test:db`, roll back), `support/` (test-only helpers). One feature per file.
- Unit tests run in plain Node. One that needs a page (`document`, `DOMParser`, `localStorage`, being online) starts with `// @vitest-environment jsdom`; leave it out otherwise, it is slow to start.
- Fakes: `FakeSupabase` (`e2e/support/fakeSupabase.ts`) in browser tests; `fake-indexeddb`, `FakeRemote` and `FakeServer` (canned answers) in unit tests. Check saves with `server.written(...)` or rows in Dexie (`toMatchObject`).
- A test that starts the device store ends with `closeBrain()` (`support/closeBrain.ts`).
- Both row fakes sit on `support/memoryServer.ts`: unknown columns (read from the migrations) and broken rules are refused. A bad seed throws. Add a server rule there only once it has caused a bug; the rest stay in `db/`.
- Seeds are typed and never fill gaps: use the builders in `support/rows.ts` (`taskRow`, `habitRow`, `habitLogRow`, `eventRow`, `questRow`).
- Never mock the Supabase client: run the real one on `support/memoryRest.ts` (`unit/sync/supabaseRemote.test.ts`).
- Lint blocks fixed waits; a check that something must NOT happen may pause with `// eslint-disable-next-line no-restricted-syntax -- waiting for something that must not happen`.
- Claude doesn't type passwords into the app; it runs `npm run test:flows`.
- Wording: import `messages` (`@/messages` in Vitest, a relative import in Playwright).
- Clock: `page.clock.install` / `vi.useFakeTimers`. Covers midnight rollover, carry-over, streaks, expired habit timers, time zones, daylight saving.
