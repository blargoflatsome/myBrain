# Database rules (Supabase / Postgres)

Claude: use the `supabase-postgres-best-practices` skill too; where it differs, this page wins.

## Tables
- Every table: `id, user_id, created_at, updated_at (server-set), deleted_at`, with RLS.
- Soft delete. Deleted rows are hidden by default in `useRows`, `readTables` and `getRow`. Readers needing them pass `{ includeDeleted: true }` (trophy and First history, day stats' quest titles). Actions checking a row's deleted copy and the sync engine read the table directly.
- Make ids on the device so offline saves never duplicate.
- Index every foreign key and every column policies filter on.
- After a network wait (`pull`, `serverCall`), re-read rows before writing, or use `engine.patch`, so newer changes aren't overwritten.

## Migrations
- Schema changes are migrations in `supabase/migrations/`: push to dev, `npm run test:db`, then prod before merging. Who may: [CONTRIBUTING.md](../../CONTRIBUTING.md#finishing).
- Before each push, merge the latest main into the branch and add `--dry-run`: it must list only this PR's migrations. Anything else, stop and ask. Commands: dev in [CLAUDE.md](../../CLAUDE.md#commands), prod in the `merge-step` skill. Keep the folder linked to dev, never prod.
- Prod gets them before CI passes, so each works with main's code **(lint: `scripts/check-migrations.mjs`; a statement safe anyway says `-- safe for main: <why>`)**. Adding is one step; removing, renaming or tightening is two (add the new shape, move code, drop the old later).
- New constraints on existing tables use `NOT VALID`.

## Security
- Policies name their role (`to authenticated`) and check ownership with `(select auth.uid()) = user_id`. Never `auth.role()`.
- UPDATE and `for all` policies need `with check` too; an UPDATE also needs a SELECT policy.
- `security definer` functions: `set search_path = ''`, check `auth.uid()` themselves, then `revoke execute … from public, anon` and `grant … to authenticated`. Never add it just to get past a permission error.
- `anon` may run only guest-link functions (`guest_*`) and the TV's (`tv_*`, SPEC §9), which check a token or device key. A security definer trigger function is revoked from `public, anon, authenticated` with no grant (`rls_security.sql` checks both).
- Views use `security_invoker = true`, or prefer a server function.
- Never decide permissions from `user_metadata`.
- No SQL built from typed text. Server functions check permissions, sizes and rate limits.

## Server functions
- Changing one: start from its current version, `npm run db:fn <name>`. If it changes which synced tables it writes, update the `changes` list of its brain action (`onServer(fn, args, changes)` in `src/<feature>/actions.ts`).
- Every limit one keeps raises `errcode = 'P0429'` (SPEC §7) **(lint: `scripts/check-limit-codes.mjs`)**.
