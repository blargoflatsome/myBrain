# Browser tests

Adds to [tests.md](tests.md). Playwright, in `src/tests/e2e/`; paths below start at `src/tests/`.

- A page check waits for its seeded data to show, not only the heading.
- New page: add a row to `e2e/support/pages.ts`. `every-page.spec.ts` then checks it (security policy, axe, 320 px); a route with no row fails `unit/router/pages.test.ts`. Rows for its data: `pageSeeds.ts`. Mark it `showsTyped` if it shows typed text, and seed that in `security.spec.ts`.
- Shared steps: `openAt(NOW)` makes a file's `open(page, path)`, `openSearch` (`e2e/support/nav.ts`), `openContacts` (`events.ts`), `offerPairing` (`tv.ts`), `server.lastWrite(table)`. Never copy them into a file.
- New window: an axe scan in `a11y.spec.ts`. Long-text samples: `e2e/support/longText.ts`.
- Sideways scroll: `expectNoSidewaysScroll(page or window)` from `e2e/support/layout.ts`; lint refuses `scrollWidth` elsewhere.
- Phones: Android and iPhone run only files in `PHONE_FILES` (`playwright.config.ts`) and tests tagged `{ tag: '@phone' }` (screen size, touch, browser engine).
- CI splits the desktop and iPhone runs over two machines each (`browser` in `.github/workflows/ci.yml`); the `e2e (...)` checks main requires pass only when every `browser` job did. Keep their names.
- CI fails a browser test that passes only on retry. A PR merges only when all checks pass.
- Debugging: `npx playwright test <file>:<line> --project=<device> --repeat-each=20`; `PW_LOG=1` prints page logs (`src/tests/e2e/support/debug.ts`); traces in `test-results/` (`npx playwright show-trace`). Never use a worktree with a `node_modules` junction.
