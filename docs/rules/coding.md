# Coding rules

Database work: also [database.md](database.md). Screens: [ui.md](ui.md). Tests: [tests.md](tests.md).

## Stack
- Vue, TypeScript, Tailwind, Vitest, Playwright, Supabase, Netlify. Free and open-source first.
- Browser features: Baseline Widely available (iPhone Safari, Android Chrome); newer only with a fallback.
- Claude: use the `modern-web-guidance` skill for HTML, CSS and browser JS. Keep its note in replies to a line.

## Code
- Vue files: template, then script, then style. Always `<script setup lang="ts">`. `PascalCase.vue`.
- A component's script opens with one comment saying what it's for, with its spec section (`// SPEC §5 Journal: ...`).
- Everything for a feature lives in `src/<feature>/` (`XView.vue` page, `rules.ts`, `components/`); `src/components/` holds only app-wide pieces. Row shapes come from `src/sync/types.ts`. More: [code-map.md](code-map.md).
- Thin components; rules and calculations in plain TS modules so they test without a browser.
- TS strict, no `any`. 2 spaces, single quotes, no semicolons, trailing commas.
- Dates as `YYYY-MM-DD`, times as `HH:MM` strings in the user's time zone. Never compare `Date` objects for days.
- **Reuse, never copy.** Look for a shared component or utility before writing one; if it's missing, make it shared first.
- Comments say why, not what. Link spec rules (and WCAG for accessibility). Exported functions get a one-line `/** */`. No commented-out code, no comments repeating a heading or naming who approved something.

## Look and accessibility (WCAG 2.2 AA)
- Tailwind with theme colour tokens; no hard-coded colours. Dark only, no light mode.
- Mobile first at 320 px wide with no sideways scrolling; responsive for larger screens.
- Every control labelled; icon buttons get `aria-label`. Tap targets ≥ 24 px, 44 px where practical.
- Nothing by colour alone. Drag or swipe also works by tap and keyboard.
- Windows use `<dialog>` with `showModal()`. Focus never hidden behind sticky bars (`scroll-margin` / `scroll-padding`). Hover-only controls also show on keyboard focus.
- Forms check on Save (`novalidate`), never browser pop-ups; focus moves to the bad field.

## Security and speed
- Secrets live only in `.env.local` (gitignored) and host env vars. Only the Supabase anon key and other public keys may reach the browser.
- Typed input is untrusted: show as text; `v-html` only after sanitizing; typed links sanitized.
- Text columns get a database size limit and a matching `maxlength`.
- Lazy-load pages per route and big libraries when first shown. Show local data; never wait on the network to draw a screen.
