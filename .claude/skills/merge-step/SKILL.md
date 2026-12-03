---
name: merge-step
description: Merge a My Brain build-step branch to main (review, Help and pictures, prod migrations, quick tests, auto-merge). Use only when the user says to merge.
---

# Merge a build step

Only when the user says to merge:

1. `/code-review medium` on the branch (tell the user only if the level it reports findings at isn't `medium`; its header's effort label can differ and doesn't count).
2. Fix what it finds, each bug with a test that fails without the fix.
3. Update Help (`/help`) and the signed-out home page for main features (SPEC §5 Home page and Help). Retake a picture only when this step changed how its screen looks, and only those shots: `npm run docs:images -- -g "<shot name>"` (shot names are in `scripts/help-images/shots.ts`; each is also its file name in `public/help/`). Wording or behind-the-scenes changes retake none.
4. Run `npm run test:quick` if anything changed since it last passed (plus `npm run test:db` when migrations changed). Don't run `test:all` or the phone tests: CI runs the full suite before the merge lands.
5. Check each new migration works with the code on main (CODING_STANDARDS §9: add in one step, drop or rename in a later one); if one doesn't, stop and tell the user. Then apply migrations to prod: `npx supabase db push --remote=lcpmvpjjvdkzebbpbymy --yes`, and read its output.
6. Push, then `gh pr merge --auto --merge` (lands only once CI passes; a CI failure gets fixed on the branch).
7. Tell the user what was tested locally and that CI covers the rest.
