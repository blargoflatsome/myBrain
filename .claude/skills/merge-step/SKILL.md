---
name: merge-step
description: Merge a My Brain build-step branch to main (review, Help and pictures, prod migrations, quick tests, auto-merge). Use only when the user says to merge.
---

# Merge a build step

Only when the user says to merge. Jordan may merge any PR; Serendipisea may merge their own, prod migrations included. For anyone else, or someone else's PR, Jordan has to say so:

1. `/code-review medium` on the branch (tell the user only if the level it reports findings at isn't `medium`; its header's effort label can differ and doesn't count).
2. Fix what it finds, each bug with a test that fails without the fix.
3. Update Help (`/help`) and the signed-out home page for main features (SPEC §5 Home page and Help). Retake a picture only when this step changed how its screen looks, and only those shots: `npm run docs:images -- -g "<shot name>"` (shot names are in `scripts/help-images/shots.ts`; each is also its file name in `public/help/`). Wording or behind-the-scenes changes retake none. To tell whether a change shows in a shot, Read its current `public/help/<shot name>.webp`. When the step changes what is stored, kept or deleted, check the Privacy policy (`src/legal/PrivacyView.vue`) says so; propose any new wording to the user first.
4. Run `npm run test:quick` only if code changed since tests last passed (`docs/rules/tests.md`) (plus `npm run test:db` when migrations changed). Don't run `test:all` or the phone tests: CI runs the full suite before the merge lands.
5. Check each new migration works with the code on main (`docs/rules/database.md`). Lint already fails on drops, renames and reshaped columns; judge the rest by reading: a rule old code relies on getting tighter, or a scheduled job switched on that main's code would mishandle until the deploy lands. If one doesn't work, stop and tell the user. Then merge the latest main into the branch and preview prod: `npx supabase db push --remote=lcpmvpjjvdkzebbpbymy --dry-run --yes`. If it lists only this PR's migrations, apply them: the same command without `--dry-run`, and read its output. Otherwise stop and tell the user.
6. Push, then `gh pr merge --auto --merge` (lands only once CI passes; a CI failure gets fixed on the branch).
7. Tell the user what was tested locally and that CI covers the rest.
