# What lint enforces

`npm run lint` (CI runs it too) fails on these. Config: `eslint.config.ts`; house rules: `build/eslint-rules.ts`; migrations: `scripts/check-migrations.mjs` and `scripts/migration-rules.mjs`.

## Enforced
- **Format:** 2 spaces, single quotes, no semicolons, trailing commas (`npx eslint . --fix`).
- **Vue files:** PascalCase name; template, script, style; `<script setup lang="ts">`; script opens with a comment.
- **TypeScript:** no `any`; exported functions have a `/** */`.
- **Look:** theme colours only (no hex, `rgb(1…)` or `red-500`); shared buttons, fields, windows and chips; icons from `AppIcon`; screens only place shared components, never restyle them, and `bare` buttons draw no box (`mentok/shared-look`, `build/shared-looks.ts`); screen edges from `style.css` tokens (`mentok/safe-area-token`).
- **Wording:** no words in templates, only symbols (Privacy and Terms excepted).
- **Forms:** `novalidate`.
- **Days:** no `getDay()`, `getHours()` or `toISOString().slice()` outside `src/time/`.
- **Data:** `useRows`, not `brain.db`; Supabase and `localStorage` only through their modules; no `innerHTML`; `v-html` needs a reason.
- **Speed:** pages load through `import()`.
- **Copies:** `jscpd`: 50 tokens in the app (`.jscpd.json`); 100 in the TypeScript tests, imports not counted (`.jscpd.tests.json`).
- **Tests:** no fixed waits, no `.only`, `test.skip` says why.
- **New migrations:** safe for main's code; row security on; the five standard columns; policies name a role, use `(select auth.uid())` and `with check`; security definer sets `search_path = ''` and is revoked; views use `security_invoker`; new constraints on old tables `not valid`; limits raise P0429.

## Exceptions
- One line: `eslint-disable-next-line <rule> -- <why>`. Migration: `-- rule exception: <why>` above the statement.
- `eslint-suppressions.json` is a backlog of undocumented functions. Never add to it; after documenting one, `npx eslint . --prune-suppressions`.

## Still needs a person
- Page cards that write their own border and corners; a class passed in through a prop.
- Spec first, comments say why, a test worth writing, reuse of something similar but not copied, `maxlength` matching the column, an index per foreign key, black and white (`bg-black`) in place of a token.
- Labels, contrast and tap size: the axe browser tests.
